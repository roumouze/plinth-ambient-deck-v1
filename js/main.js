import { AnalogAudioEngine } from "./audio-engine.js";
import { AmbientCanvas } from "./ambient-canvas.js";
import { RotaryKnob, RpmSwitch } from "./controls.js";
import { TurntableController } from "./turntable.js";

const audio = new AnalogAudioEngine();
const ambientCanvas = new AmbientCanvas(document.getElementById("ambient-canvas"));

// Telemetry Elements
const statusDotEl = document.getElementById("status-dot");
const readoutStateEl = document.getElementById("readout-state");
const readoutRpmEl = document.getElementById("readout-rpm");
const readoutPitchEl = document.getElementById("readout-pitch");
const readoutDbEl = document.getElementById("readout-db");
const readoutFreqEl = document.getElementById("readout-freq");

const valVolumeEl = document.getElementById("val-volume");
const valTextureEl = document.getElementById("val-texture");
const valPitchEl = document.getElementById("val-pitch");
const valRpmEl = document.getElementById("val-rpm");

let currentBaseRpm = 33.333;
let currentPitchPercent = 0;

function formatDb(db) {
  if (!Number.isFinite(db) || db <= -48) return "-∞ dB";
  return `${db.toFixed(1)} dB`;
}

function formatPitch(p) {
  const sign = p > 0 ? "+" : "";
  return `${sign}${p.toFixed(1)}%`;
}

// Initialize Turntable
const turntable = new TurntableController({
  audio,
  onStateChange: ({ state }) => {
    readoutStateEl.textContent = state;
    statusDotEl.classList.remove("cued", "playing");
    if (state === "CUED") statusDotEl.classList.add("cued");
    if (state === "PLAYING") statusDotEl.classList.add("playing");
  },
  onThemeChange: (theme) => {
    document.body.dataset.theme = theme;
    ambientCanvas.setTheme(theme);
  },
});

// Initialize Tactile Controls
const volumeKnob = new RotaryKnob(document.getElementById("knob-volume"), {
  min: 0,
  max: 100,
  value: 72,
  step: 1,
  onChange: (_val, norm) => {
    audio.ensureContext();
    audio.setVolume(norm);
    const dbText = formatDb(audio.getMasterDb());
    valVolumeEl.textContent = dbText;
    readoutDbEl.textContent = dbText;
  },
});

new RotaryKnob(document.getElementById("knob-texture"), {
  min: 0,
  max: 100,
  value: 42,
  step: 1,
  onChange: (val, norm) => {
    audio.ensureContext();
    audio.setTexture(norm);
    valTextureEl.textContent = `${Math.round(val)}%`;
  },
});

new RotaryKnob(document.getElementById("knob-pitch"), {
  min: -8,
  max: 8,
  value: 0,
  step: 0.2,
  onChange: (val) => {
    audio.ensureContext();
    currentPitchPercent = val;
    const text = formatPitch(val);
    valPitchEl.textContent = text;
    readoutPitchEl.textContent = text;
    syncSpeed();
  },
});

new RpmSwitch(document.getElementById("rpm-toggle"), {
  onChange: (rpm) => {
    audio.ensureContext();
    audio.playSwitchClick();
    currentBaseRpm = rpm;
    syncSpeed();
  },
});

function syncSpeed() {
  audio.setSpeed(currentBaseRpm, currentPitchPercent);
  turntable.setSpeed(currentBaseRpm, currentPitchPercent);
  const effectiveTarget = currentBaseRpm * (1 + currentPitchPercent / 100);
  valRpmEl.textContent = effectiveTarget.toFixed(1);
}

// Initial readout sync
valVolumeEl.textContent = formatDb(audio.getMasterDb());
readoutDbEl.textContent = valVolumeEl.textContent;
syncSpeed();

// Keyboard shortcut: Spacebar to cue/lift when a record is loaded
window.addEventListener("keydown", (e) => {
  if (e.code === "Space" && document.activeElement?.tagName !== "BUTTON") {
    if (turntable.loadedTrack) {
      e.preventDefault();
      audio.ensureContext();
      turntable.toggleCue();
    }
  }
});

// 60fps Main Animation & Telemetry Loop
let lastTime = performance.now();
let telemetryTimer = 0;

function tick(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;

  turntable.update(dt);
  ambientCanvas.update(dt, audio.speedRatio);

  telemetryTimer += dt;
  if (telemetryTimer >= 0.09) {
    telemetryTimer = 0;
    readoutRpmEl.textContent = `${turntable.currentRpm.toFixed(1)} RPM`;

    const peakHz = audio.getPeakFrequency();
    readoutFreqEl.textContent = peakHz ? `${peakHz} Hz` : "--- Hz";
  }

  requestAnimationFrame(tick);
}

requestAnimationFrame(tick);
