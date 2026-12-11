/**
 * PLINTH — 100% Procedural Web Audio Engine
 * Zero external audio files. Warm analog filtering, foley physics,
 * vinyl surface texture, and 4 generative ambient worlds.
 */

function createPinkNoiseBuffer(ctx, seconds = 6) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.05;
      b6 = white * 0.115926;
      data[i] = Math.max(-1, Math.min(1, pink));
    }
  }
  return buffer;
}

function createBrownNoiseBuffer(ctx, seconds = 6) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * white) / 1.02;
      data[i] = Math.max(-1, Math.min(1, lastOut * 3.2));
    }
  }
  return buffer;
}

function createVinylCrackleBuffer(ctx, seconds = 8) {
  const length = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let i = 0;
    while (i < length) {
      // Sparse micro dust ticks + rare soft surface pops
      if (Math.random() < 0.0011) {
        const amp = (0.12 + Math.random() * 0.55) * (Math.random() < 0.5 ? 1 : -1);
        const decayLen = Math.floor(24 + Math.random() * 90);
        for (let k = 0; k < decayLen && i + k < length; k++) {
          const env = Math.exp(-k / (6 + Math.random() * 14));
          data[i + k] += amp * env * (Math.random() * 0.6 + 0.4);
        }
        i += Math.floor(decayLen * 0.5);
      } else {
        // Subtle organic groove micro-grit
        data[i] += (Math.random() * 2 - 1) * 0.008;
        i++;
      }
    }
  }
  return buffer;
}

function createSoftSaturationCurve(amount = 1.6) {
  const samples = 1024;
  const curve = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.tanh(x * amount) / Math.tanh(amount);
  }
  return curve;
}

function midiToHz(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export class AnalogAudioEngine {
  constructor() {
    this.ctx = null;
    this.initialized = false;

    // Parameters
    this.volume = 0.72; // 0..1
    this.texture = 0.42; // 0..1
    this.baseRpm = 33.333;
    this.pitchPercent = 0; // -8..+8
    this.speedRatio = 1.0;

    // Master nodes
    this.masterGain = null;
    this.ambianceBus = null;
    this.foleyBus = null;
    this.analyser = null;
    this.freqData = null;

    // Buffers
    this.pinkBuffer = null;
    this.brownBuffer = null;
    this.crackleBuffer = null;

    // Continuous vinyl surface layer (active when needle is dropped)
    this.surfaceLayer = null;

    // Active ambiance session
    this.activeAmbiance = null;
    this.isPlaying = false;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();

      this.pinkBuffer = createPinkNoiseBuffer(this.ctx, 7);
      this.brownBuffer = createBrownNoiseBuffer(this.ctx, 7);
      this.crackleBuffer = createVinylCrackleBuffer(this.ctx, 8);

      // Warm analog master bus
      this.ambianceBus = this.ctx.createGain();
      this.ambianceBus.gain.value = 0;

      this.foleyBus = this.ctx.createGain();
      this.foleyBus.gain.value = 1.0;

      const warmLowpass = this.ctx.createBiquadFilter();
      warmLowpass.type = "lowpass";
      warmLowpass.frequency.value = 11800;
      warmLowpass.Q.value = 0.6;

      const saturator = this.ctx.createWaveShaper();
      saturator.curve = createSoftSaturationCurve(1.45);
      saturator.oversample = "2x";

      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 18;
      compressor.ratio.value = 3;
      compressor.attack.value = 0.012;
      compressor.release.value = 0.22;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this._volumeToGain(this.volume);

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.84;
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);

      this.ambianceBus.connect(warmLowpass);
      this.foleyBus.connect(warmLowpass);
      warmLowpass.connect(saturator);
      saturator.connect(compressor);
      compressor.connect(this.masterGain);
      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);

      this.initialized = true;
    }

    if (this.ctx.state === "suspended") {
      this.ctx.resume();
    }
    return this.ctx;
  }

  _volumeToGain(v) {
    if (v <= 0.005) return 0;
    // Musical logarithmic taper (-48dB .. 0dB)
    return Math.pow(v, 1.8) * 0.92;
  }

  getMasterDb() {
    if (this.volume <= 0.005) return -Infinity;
    const gain = this._volumeToGain(this.volume);
    return 20 * Math.log10(gain);
  }

  setVolume(norm) {
    this.volume = Math.max(0, Math.min(1, norm));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        this._volumeToGain(this.volume),
        this.ctx.currentTime,
        0.03
      );
    }
  }

  setTexture(norm) {
    this.texture = Math.max(0, Math.min(1, norm));
    this._updateSurfaceLevels();
  }

  setSpeed(baseRpm, pitchPercent) {
    this.baseRpm = baseRpm;
    this.pitchPercent = pitchPercent;
    this.speedRatio = (baseRpm / 33.333) * (1 + pitchPercent / 100);

    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (this.surfaceLayer) {
      this.surfaceLayer.crackleSrc.playbackRate.setTargetAtTime(
        this.speedRatio,
        now,
        0.05
      );
      this.surfaceLayer.hissSrc.playbackRate.setTargetAtTime(
        0.85 + 0.15 * this.speedRatio,
        now,
        0.05
      );
    }

    if (this.activeAmbiance && typeof this.activeAmbiance.onSpeedChange === "function") {
      this.activeAmbiance.onSpeedChange(this.speedRatio, now);
    }
  }

  _updateSurfaceLevels() {
    if (!this.ctx || !this.surfaceLayer) return;
    const now = this.ctx.currentTime;
    const t = this.texture;
    // Subtle groove floor even at 0%, warm hiss & crackle scaling smoothly
    const crackleAmt = 0.018 + Math.pow(t, 1.35) * 0.24;
    const hissAmt = 0.004 + Math.pow(t, 1.25) * 0.055;
    this.surfaceLayer.crackleGain.gain.setTargetAtTime(crackleAmt, now, 0.05);
    this.surfaceLayer.hissGain.gain.setTargetAtTime(hissAmt, now, 0.05);
  }

  // =========================================================================
  // Procedural Foley Sounds (Record Thud, Switch Click, Needle-Drop Pop)
  // =========================================================================

  playRecordLoadThud() {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;

    // Soft damped mechanical body thud
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(36, now + 0.075);

    oscGain.gain.setValueAtTime(0.001, now);
    oscGain.gain.linearRampToValueAtTime(0.24, now + 0.006);
    oscGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.11);

    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 260;

    osc.connect(lp);
    lp.connect(oscGain);
    oscGain.connect(this.foleyBus);
    osc.start(now);
    osc.stop(now + 0.12);

    // Subtle felt slipmat brush
    const noise = ctx.createBufferSource();
    noise.buffer = this.brownBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 340;
    bp.Q.value = 1.2;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.08, now);
    nGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.065);

    noise.connect(bp);
    bp.connect(nGain);
    nGain.connect(this.foleyBus);
    noise.start(now, Math.random() * 2, 0.08);
  }

  playSwitchClick() {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.pinkBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1650;
    bp.Q.value = 2.4;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.018);

    noise.connect(bp);
    bp.connect(gain);
    gain.connect(this.foleyBus);
    noise.start(now, Math.random() * 2, 0.025);

    // Micro mechanical housing tick
    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(90, now + 0.02);
    oGain.gain.setValueAtTime(0.09, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
    osc.connect(oGain);
    oGain.connect(this.foleyBus);
    osc.start(now);
    osc.stop(now + 0.025);
  }

  playNeedleDropPop() {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;

    // 1. Stylus cartridge low-end touchdown bump
    const bump = ctx.createOscillator();
    const bGain = ctx.createGain();
    bump.type = "sine";
    bump.frequency.setValueAtTime(98, now);
    bump.frequency.exponentialRampToValueAtTime(34, now + 0.06);
    bGain.gain.setValueAtTime(0.001, now);
    bGain.gain.linearRampToValueAtTime(0.28, now + 0.004);
    bGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.09);
    bump.connect(bGain);
    bGain.connect(this.foleyBus);
    bump.start(now);
    bump.stop(now + 0.1);

    // 2. Crisp vinyl lead-in pop transient
    const popBuf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.04), ctx.sampleRate);
    const data = popBuf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.0035));
    }
    const popSrc = ctx.createBufferSource();
    popSrc.buffer = popBuf;
    const popFilter = ctx.createBiquadFilter();
    popFilter.type = "bandpass";
    popFilter.frequency.value = 1350;
    popFilter.Q.value = 1.1;
    const popGain = ctx.createGain();
    popGain.gain.value = 0.24;

    popSrc.connect(popFilter);
    popFilter.connect(popGain);
    popGain.connect(this.foleyBus);
    popSrc.start(now);

    // 3. Brief lead-in groove swoosh
    const leadIn = ctx.createBufferSource();
    leadIn.buffer = this.pinkBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 900;
    const lGain = ctx.createGain();
    lGain.gain.setValueAtTime(0.001, now);
    lGain.gain.linearRampToValueAtTime(0.045, now + 0.06);
    lGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.34);
    leadIn.connect(lp);
    lp.connect(lGain);
    lGain.connect(this.foleyBus);
    leadIn.start(now, Math.random() * 3, 0.36);
  }

  playNeedleLiftClick() {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(65, now + 0.035);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(gain);
    gain.connect(this.foleyBus);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  // =========================================================================
  // Playback Lifecycle
  // =========================================================================

  startTrack(trackId) {
    const ctx = this.ensureContext();
    const now = ctx.currentTime;

    this.stopTrack(true);
    this.isPlaying = true;

    this._startSurfaceLayer();
    this.activeAmbiance = this._buildAmbiance(trackId);

    // Ensure master ambiance bus is open while each session manages its own fade
    this.ambianceBus.gain.cancelScheduledValues(now);
    this.ambianceBus.gain.setValueAtTime(1.0, now);
  }

  stopTrack(immediate = false) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.isPlaying = false;

    const fadeSec = immediate ? 0.06 : 0.75;

    const oldSurface = this.surfaceLayer;
    const oldAmbiance = this.activeAmbiance;
    this.surfaceLayer = null;
    this.activeAmbiance = null;

    if (oldSurface) {
      oldSurface.master.gain.cancelScheduledValues(now);
      oldSurface.master.gain.setValueAtTime(oldSurface.master.gain.value, now);
      oldSurface.master.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
    }

    if (oldAmbiance) {
      oldAmbiance.stopScheduling();
      oldAmbiance.fadeOut(now, fadeSec);
    }

    setTimeout(() => {
      if (oldSurface) oldSurface.dispose();
      if (oldAmbiance) oldAmbiance.dispose();
    }, (fadeSec + 0.15) * 1000);
  }

  _startSurfaceLayer() {
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.linearRampToValueAtTime(1.0, now + 0.25);

    // Vinyl dust crackle
    const crackleSrc = ctx.createBufferSource();
    crackleSrc.buffer = this.crackleBuffer;
    crackleSrc.loop = true;
    crackleSrc.playbackRate.value = this.speedRatio;

    const crackleHp = ctx.createBiquadFilter();
    crackleHp.type = "highpass";
    crackleHp.frequency.value = 380;

    const crackleLp = ctx.createBiquadFilter();
    crackleLp.type = "lowpass";
    crackleLp.frequency.value = 5400;

    const crackleGain = ctx.createGain();

    crackleSrc.connect(crackleHp);
    crackleHp.connect(crackleLp);
    crackleLp.connect(crackleGain);
    crackleGain.connect(master);

    // Warm analog tape hiss + gentle sub rumble
    const hissSrc = ctx.createBufferSource();
    hissSrc.buffer = this.pinkBuffer;
    hissSrc.loop = true;
    hissSrc.playbackRate.value = 0.85 + 0.15 * this.speedRatio;

    const hissHp = ctx.createBiquadFilter();
    hissHp.type = "highpass";
    hissHp.frequency.value = 360;

    const hissLp = ctx.createBiquadFilter();
    hissLp.type = "lowpass";
    hissLp.frequency.value = 3900;

    const hissGain = ctx.createGain();

    hissSrc.connect(hissHp);
    hissHp.connect(hissLp);
    hissLp.connect(hissGain);
    hissGain.connect(master);

    master.connect(this.foleyBus);
    crackleSrc.start(now, Math.random() * 4);
    hissSrc.start(now, Math.random() * 4);

    this.surfaceLayer = {
      master,
      crackleSrc,
      crackleGain,
      hissSrc,
      hissGain,
      dispose: () => {
        try {
          crackleSrc.stop();
          hissSrc.stop();
          master.disconnect();
        } catch {}
      },
    };

    this._updateSurfaceLevels();
  }

  // =========================================================================
  // Shared Musical & Delay Utilities
  // =========================================================================

  _createStereoTapeDelay(rootOut, delayTimeSec = 0.36, feedbackAmt = 0.34, wetAmt = 0.32) {
    const ctx = this.ctx;
    const input = ctx.createGain();
    const delayL = ctx.createDelay(2.0);
    const delayR = ctx.createDelay(2.0);
    delayL.delayTime.value = delayTimeSec;
    delayR.delayTime.value = delayTimeSec * 1.33;

    const fbL = ctx.createGain();
    const fbR = ctx.createGain();
    fbL.gain.value = feedbackAmt;
    fbR.gain.value = feedbackAmt * 0.9;

    const lpL = ctx.createBiquadFilter();
    const lpR = ctx.createBiquadFilter();
    lpL.type = "lowpass";
    lpR.type = "lowpass";
    lpL.frequency.value = 1850;
    lpR.frequency.value = 1650;

    const merger = ctx.createChannelMerger(2);
    const wetGain = ctx.createGain();
    wetGain.gain.value = wetAmt;

    input.connect(delayL);
    input.connect(delayR);

    delayL.connect(lpL);
    lpL.connect(fbL);
    fbL.connect(delayR);

    delayR.connect(lpR);
    lpR.connect(fbR);
    fbR.connect(delayL);

    lpL.connect(merger, 0, 0);
    lpR.connect(merger, 0, 1);
    merger.connect(wetGain);
    wetGain.connect(rootOut);

    input.dispose = () => {
      try {
        fbL.gain.value = 0;
        fbR.gain.value = 0;
        input.disconnect();
        wetGain.disconnect();
      } catch {}
    };

    return input;
  }

  _createSessionBase() {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.setValueAtTime(0.0001, now);
    out.gain.linearRampToValueAtTime(1.0, now + 1.45);
    out.connect(this.ambianceBus);

    const nodes = [];
    const timers = [];
    const activeVoices = new Set();
    let active = true;

    const trackVoice = (osc, baseHz) => {
      const entry = { osc, baseHz };
      activeVoices.add(entry);
      osc.addEventListener("ended", () => activeVoices.delete(entry), { once: true });
    };

    const schedule = (fn, delayMs) => {
      if (!active) return;
      const id = setTimeout(() => {
        if (active) fn();
      }, delayMs);
      timers.push(id);
    };

    return {
      out,
      nodes,
      activeVoices,
      isActive: () => active,
      trackVoice,
      schedule,
      buildHandle: (delaySend, onCustomSpeed) => ({
        onSpeedChange: (ratio, t) => {
          activeVoices.forEach(({ osc, baseHz }) => {
            try {
              osc.frequency.setTargetAtTime(baseHz * ratio, t, 0.06);
            } catch {}
          });
          if (onCustomSpeed) onCustomSpeed(ratio, t);
        },
        stopScheduling: () => {
          active = false;
          timers.forEach(clearTimeout);
          timers.length = 0;
        },
        fadeOut: (t, fadeSec) => {
          out.gain.cancelScheduledValues(t);
          out.gain.setValueAtTime(out.gain.value, t);
          out.gain.linearRampToValueAtTime(0.0001, t + fadeSec);
        },
        dispose: () => {
          active = false;
          timers.forEach(clearTimeout);
          nodes.forEach((n) => {
            try { n.stop(); } catch {}
          });
          if (delaySend && delaySend.dispose) delaySend.dispose();
          try { out.disconnect(); } catch {}
        },
      }),
    };
  }

  _buildAmbiance(trackId) {
    switch (trackId) {
      case "kyoto-rain":
        return this._createKyotoRain();
      case "late-shift-subway":
        return this._createSubway();
      case "desert-observatory":
        return this._createDesertObservatory();
      case "analog-library":
      default:
        return this._createAnalogLibrary();
    }
  }

  // =========================================================================
  // 01 // KYOTO RAIN (02:14 AM)
  // Filtered rain on wooden eaves + low rumble + detuned lo-fi Rhodes chords
  // =========================================================================
  _createKyotoRain() {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const session = this._createSessionBase();
    const { out, nodes, trackVoice, schedule, buildHandle } = session;
    const delaySend = this._createStereoTapeDelay(out, 0.38, 0.38, 0.34);

    // 1. Steady rain on wooden eaves (warm body + delicate patter)
    const rainBody = ctx.createBufferSource();
    rainBody.buffer = this.pinkBuffer;
    rainBody.loop = true;
    rainBody.playbackRate.value = 0.85 + 0.15 * this.speedRatio;
    const bodyLp = ctx.createBiquadFilter();
    bodyLp.type = "lowpass";
    bodyLp.frequency.value = 720;
    const bodyGain = ctx.createGain();
    bodyGain.gain.value = 0.34;
    rainBody.connect(bodyLp);
    bodyLp.connect(bodyGain);
    bodyGain.connect(out);
    rainBody.start(now);

    const rainPatter = ctx.createBufferSource();
    rainPatter.buffer = this.pinkBuffer;
    rainPatter.loop = true;
    rainPatter.playbackRate.value = this.speedRatio;
    const patterBp = ctx.createBiquadFilter();
    patterBp.type = "bandpass";
    patterBp.frequency.value = 2150;
    patterBp.Q.value = 0.75;
    const patterGain = ctx.createGain();
    patterGain.gain.value = 0.14;
    rainPatter.connect(patterBp);
    patterBp.connect(patterGain);
    patterGain.connect(out);
    rainPatter.start(now, 1.7);

    // Slow rain swell LFO
    const swellLfo = ctx.createOscillator();
    swellLfo.frequency.value = 0.085;
    const swellAmt = ctx.createGain();
    swellAmt.gain.value = 0.045;
    swellLfo.connect(swellAmt);
    swellAmt.connect(patterGain.gain);
    swellLfo.start(now);

    // 2. Distant low-pass rumble
    const rumble = ctx.createBufferSource();
    rumble.buffer = this.brownBuffer;
    rumble.loop = true;
    const rumbleLp = ctx.createBiquadFilter();
    rumbleLp.type = "lowpass";
    rumbleLp.frequency.value = 92;
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0.22;
    rumble.connect(rumbleLp);
    rumbleLp.connect(rumbleGain);
    rumbleGain.connect(out);
    rumble.start(now);

    const rumbleLfo = ctx.createOscillator();
    rumbleLfo.frequency.value = 0.045;
    const rumbleLfoAmt = ctx.createGain();
    rumbleLfoAmt.gain.value = 0.12;
    rumbleLfo.connect(rumbleLfoAmt);
    rumbleLfoAmt.connect(rumbleGain.gain);
    rumbleLfo.start(now);

    nodes.push(rainBody, rainPatter, swellLfo, rumble, rumbleLfo);

    // 3. Warm detuned lo-fi electric piano chords (Dm11 -> G13 -> Cmaj9 -> Am9)
    const chords = [
      [50, 57, 60, 64, 67],
      [43, 55, 59, 64, 69],
      [48, 55, 59, 62, 67],
      [45, 52, 55, 59, 64],
    ];
    let chordIdx = 0;

    const triggerRhodesChord = () => {
      if (!session.isActive()) return;
      const t = ctx.currentTime;
      const notes = chords[chordIdx % chords.length];
      chordIdx++;

      notes.forEach((midi, idx) => {
        const start = t + idx * (0.048 / this.speedRatio);
        const dur = 4.6 / this.speedRatio;
        const baseHz = midiToHz(midi);

        const oscA = ctx.createOscillator();
        const oscB = ctx.createOscillator();
        oscA.type = "sine";
        oscB.type = "triangle";
        oscA.frequency.value = baseHz * 0.9982 * this.speedRatio;
        oscB.frequency.value = baseHz * 1.0018 * this.speedRatio;
        trackVoice(oscA, baseHz * 0.9982);
        trackVoice(oscB, baseHz * 1.0018);

        const tine = ctx.createOscillator();
        tine.type = "sine";
        tine.frequency.value = baseHz * 2 * this.speedRatio;
        trackVoice(tine, baseHz * 2);
        const tineGain = ctx.createGain();
        tineGain.gain.setValueAtTime(0.0001, start);
        tineGain.gain.linearRampToValueAtTime(0.022, start + 0.008);
        tineGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.45);

        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(1650, start);
        lp.frequency.exponentialRampToValueAtTime(620, start + dur * 0.8);

        const voiceGain = ctx.createGain();
        voiceGain.gain.setValueAtTime(0.0001, start);
        voiceGain.gain.linearRampToValueAtTime(0.048, start + 0.032);
        voiceGain.gain.exponentialRampToValueAtTime(0.0006, start + dur);

        const pan = ctx.createStereoPanner();
        pan.pan.value = (idx - 2) * 0.14;

        oscA.connect(lp);
        oscB.connect(lp);
        tine.connect(tineGain);
        tineGain.connect(lp);
        lp.connect(voiceGain);
        voiceGain.connect(pan);
        pan.connect(out);
        pan.connect(delaySend);

        oscA.start(start);
        oscB.start(start);
        tine.start(start);
        oscA.stop(start + dur + 0.1);
        oscB.stop(start + dur + 0.1);
        tine.stop(start + 0.5);
      });

      schedule(triggerRhodesChord, (4200 + Math.random() * 600) / this.speedRatio);
    };

    // Occasional soft water drip
    const triggerDrip = () => {
      if (!session.isActive()) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const pan = ctx.createStereoPanner();
      const f = (780 + Math.random() * 520) * this.speedRatio;
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.35, t + 0.045);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.024, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
      pan.pan.value = Math.random() * 1.4 - 0.7;

      osc.connect(gain);
      gain.connect(pan);
      pan.connect(delaySend);
      osc.start(t);
      osc.stop(t + 0.09);

      schedule(triggerDrip, (1600 + Math.random() * 2600) / this.speedRatio);
    };

    schedule(triggerRhodesChord, 350);
    schedule(triggerDrip, 1200);

    return buildHandle(delaySend, (ratio, t) => {
      rainBody.playbackRate.setTargetAtTime(0.85 + 0.15 * ratio, t, 0.08);
      rainPatter.playbackRate.setTargetAtTime(ratio, t, 0.08);
    });
  }

  // =========================================================================
  // 02 // LATE SHIFT SUBWAY
  // Low mechanical train hum + rhythmic rail joints + tape pad + distant chimes
  // =========================================================================
  _createSubway() {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const session = this._createSessionBase();
    const { out, nodes, trackVoice, schedule, buildHandle } = session;
    const delaySend = this._createStereoTapeDelay(out, 0.44, 0.42, 0.36);

    // 1. Mechanical train hum (sub drone + warm harmonic)
    [52, 78, 104].forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? "sine" : "triangle";
      osc.frequency.value = f * this.speedRatio;
      trackVoice(osc, f);
      const g = ctx.createGain();
      g.gain.value = idx === 0 ? 0.18 : idx === 1 ? 0.06 : 0.035;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 180;
      osc.connect(lp);
      lp.connect(g);
      g.connect(out);
      osc.start(now);
      nodes.push(osc);
    });

    // 2. Soft metallic rail car resonance
    const carNoise = ctx.createBufferSource();
    carNoise.buffer = this.brownBuffer;
    carNoise.loop = true;
    carNoise.playbackRate.value = 0.85 + 0.15 * this.speedRatio;
    const carLp = ctx.createBiquadFilter();
    carLp.type = "lowpass";
    carLp.frequency.value = 260;
    const carGain = ctx.createGain();
    carGain.gain.value = 0.25;
    carNoise.connect(carLp);
    carLp.connect(carGain);
    carGain.connect(out);
    carNoise.start(now);

    const metalNoise = ctx.createBufferSource();
    metalNoise.buffer = this.pinkBuffer;
    metalNoise.loop = true;
    const metalBp = ctx.createBiquadFilter();
    metalBp.type = "bandpass";
    metalBp.frequency.value = 390;
    metalBp.Q.value = 5.5;
    const metalGain = ctx.createGain();
    metalGain.gain.value = 0.035;
    metalNoise.connect(metalBp);
    metalBp.connect(metalGain);
    metalGain.connect(out);
    metalNoise.start(now, 2.2);

    const metalLfo = ctx.createOscillator();
    metalLfo.frequency.value = 0.22;
    const metalLfoGain = ctx.createGain();
    metalLfoGain.gain.value = 75;
    metalLfo.connect(metalLfoGain);
    metalLfoGain.connect(metalBp.frequency);
    metalLfo.start(now);

    // 3. Warm analog tape pad (C3 - G3 - Eb4)
    [48, 55, 63].forEach((midi) => {
      const base = midiToHz(midi);
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.value = base * this.speedRatio;
      trackVoice(osc, base);
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 360;
      lp.Q.value = 0.9;
      const g = ctx.createGain();
      g.gain.value = 0.032;
      osc.connect(lp);
      lp.connect(g);
      g.connect(out);
      osc.start(now);
      nodes.push(osc);
    });

    nodes.push(carNoise, metalNoise, metalLfo);

    // 4. Rhythmic rail-joint pulse (ca-chunk ... ca-chunk)
    const triggerRailClack = () => {
      if (!session.isActive()) return;
      const t = ctx.currentTime;
      const offsets = [0, 0.16 / this.speedRatio];

      offsets.forEach((off, idx) => {
        const hitTime = t + off;
        const src = ctx.createBufferSource();
        src.buffer = this.brownBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = (idx === 0 ? 155 : 130) * this.speedRatio;
        bp.Q.value = 1.4;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, hitTime);
        g.gain.linearRampToValueAtTime(idx === 0 ? 0.18 : 0.13, hitTime + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0008, hitTime + 0.14);
        src.connect(bp);
        bp.connect(g);
        g.connect(out);
        src.start(hitTime, Math.random() * 3, 0.16);
      });

      schedule(triggerRailClack, 980 / this.speedRatio);
    };

    // 5. Sparse distant station chime harmonics
    const chimePairs = [
      [79, 86],
      [75, 82],
      [72, 79],
    ];
    let chimeIdx = 0;

    const triggerChime = () => {
      if (!session.isActive()) return;
      const t = ctx.currentTime;
      const pair = chimePairs[chimeIdx % chimePairs.length];
      chimeIdx++;

      pair.forEach((midi, i) => {
        const start = t + i * (0.34 / this.speedRatio);
        const baseHz = midiToHz(midi);
        const osc = ctx.createOscillator();
        osc.type = "sine";
        osc.frequency.value = baseHz * this.speedRatio;
        trackVoice(osc, baseHz);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(0.028, start + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0001, start + 2.8);
        const pan = ctx.createStereoPanner();
        pan.pan.value = i === 0 ? -0.35 : 0.35;

        osc.connect(g);
        g.connect(pan);
        pan.connect(out);
        pan.connect(delaySend);
        osc.start(start);
        osc.stop(start + 2.9);
      });

      schedule(triggerChime, (5600 + Math.random() * 2400) / this.speedRatio);
    };

    schedule(triggerRailClack, 200);
    schedule(triggerChime, 1400);

    return buildHandle(delaySend, (ratio, t) => {
      carNoise.playbackRate.setTargetAtTime(0.85 + 0.15 * ratio, t, 0.08);
    });
  }

  // =========================================================================
  // 03 // DESERT OBSERVATORY
  // Gentle oscillating dry wind + deep warm analog drone + sparse kalimba/bells
  // =========================================================================
  _createDesertObservatory() {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const session = this._createSessionBase();
    const { out, nodes, trackVoice, schedule, buildHandle } = session;
    const delaySend = this._createStereoTapeDelay(out, 0.48, 0.44, 0.42);

    // 1. Oscillating dry canyon/dome wind (two sweeping bandpass channels)
    const createWindStream = (centerHz, sweepHz, lfoHz, panVal, gainVal) => {
      const src = ctx.createBufferSource();
      src.buffer = this.pinkBuffer;
      src.loop = true;
      src.playbackRate.value = 0.8 + 0.2 * this.speedRatio;

      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = centerHz;
      bp.Q.value = 2.6;

      const lfo = ctx.createOscillator();
      lfo.frequency.value = lfoHz;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = sweepHz;
      lfo.connect(lfoGain);
      lfoGain.connect(bp.frequency);

      const g = ctx.createGain();
      g.gain.value = gainVal;

      const pan = ctx.createStereoPanner();
      pan.pan.value = panVal;

      src.connect(bp);
      bp.connect(g);
      g.connect(pan);
      pan.connect(out);

      src.start(now, Math.random() * 3);
      lfo.start(now);
      nodes.push(src, lfo);
      return src;
    };

    const windL = createWindStream(380, 170, 0.065, -0.38, 0.19);
    const windR = createWindStream(580, 220, 0.092, 0.38, 0.14);

    // 2. Deep warm analog drone (D2 + A2 + soft E3 shimmer)
    [
      { freq: 73.42, type: "sine", gain: 0.16 },
      { freq: 110.0, type: "triangle", gain: 0.065 },
      { freq: 164.81, type: "sine", gain: 0.032 },
    ].forEach((d) => {
      const osc = ctx.createOscillator();
      osc.type = d.type;
      osc.frequency.value = d.freq * this.speedRatio;
      trackVoice(osc, d.freq);
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 340;
      const g = ctx.createGain();
      g.gain.value = d.gain;
      osc.connect(lp);
      lp.connect(g);
      g.connect(out);
      osc.start(now);
      nodes.push(osc);
    });

    // 3. Sparse soft pentatonic kalimba / bell notes
    const scale = [62, 64, 67, 69, 74, 76, 79, 81];
    const triggerKalimba = () => {
      if (!session.isActive()) return;
      const t = ctx.currentTime;
      const midi = scale[Math.floor(Math.random() * scale.length)];
      const baseHz = midiToHz(midi);

      const body = ctx.createOscillator();
      body.type = "sine";
      body.frequency.value = baseHz * this.speedRatio;
      trackVoice(body, baseHz);

      const overtone = ctx.createOscillator();
      overtone.type = "triangle";
      overtone.frequency.value = baseHz * 2.0 * this.speedRatio;
      trackVoice(overtone, baseHz * 2.0);

      const overtoneGain = ctx.createGain();
      overtoneGain.gain.setValueAtTime(0.0001, t);
      overtoneGain.gain.linearRampToValueAtTime(0.018, t + 0.006);
      overtoneGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.068, t + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 2.4);

      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 2100;

      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.random() * 1.1 - 0.55;

      body.connect(lp);
      overtone.connect(overtoneGain);
      overtoneGain.connect(lp);
      lp.connect(env);
      env.connect(pan);
      pan.connect(out);
      pan.connect(delaySend);

      body.start(t);
      overtone.start(t);
      body.stop(t + 2.5);
      overtone.stop(t + 0.3);

      schedule(triggerKalimba, (1500 + Math.random() * 2400) / this.speedRatio);
    };

    schedule(triggerKalimba, 700);

    return buildHandle(delaySend, (ratio, t) => {
      windL.playbackRate.setTargetAtTime(0.8 + 0.2 * ratio, t, 0.08);
      windR.playbackRate.setTargetAtTime(0.8 + 0.2 * ratio, t, 0.08);
    });
  }

  // =========================================================================
  // 04 // ANALOG LIBRARY
  // Cozy fireplace crackle + heavy warm tape hiss + slow felt-piano m7 voicings
  // =========================================================================
  _createAnalogLibrary() {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const session = this._createSessionBase();
    const { out, nodes, trackVoice, schedule, buildHandle } = session;
    const delaySend = this._createStereoTapeDelay(out, 0.32, 0.28, 0.24);

    // 1. Warm fireplace low rumble
    const hearth = ctx.createBufferSource();
    hearth.buffer = this.brownBuffer;
    hearth.loop = true;
    const hearthLp = ctx.createBiquadFilter();
    hearthLp.type = "lowpass";
    hearthLp.frequency.value = 115;
    const hearthGain = ctx.createGain();
    hearthGain.gain.value = 0.28;
    hearth.connect(hearthLp);
    hearthLp.connect(hearthGain);
    hearthGain.connect(out);
    hearth.start(now);

    // 2. Heavy warm tape / room hiss floor
    const roomHiss = ctx.createBufferSource();
    roomHiss.buffer = this.pinkBuffer;
    roomHiss.loop = true;
    roomHiss.playbackRate.value = 0.85 + 0.15 * this.speedRatio;
    const hissHp = ctx.createBiquadFilter();
    hissHp.type = "highpass";
    hissHp.frequency.value = 220;
    const hissLp = ctx.createBiquadFilter();
    hissLp.type = "lowpass";
    hissLp.frequency.value = 1650;
    const hissGain = ctx.createGain();
    hissGain.gain.value = 0.065;
    roomHiss.connect(hissHp);
    hissHp.connect(hissLp);
    hissLp.connect(hissGain);
    hissGain.connect(out);
    roomHiss.start(now, 0.8);

    nodes.push(hearth, roomHiss);

    // 3. Organic procedural fireplace crackle impulses
    const triggerFireCrackle = () => {
      if (!session.isActive()) return;
      const t = ctx.currentTime;
      const burstCount = Math.random() < 0.35 ? 2 : 1;

      for (let b = 0; b < burstCount; b++) {
        const start = t + b * 0.035;
        const len = Math.floor(ctx.sampleRate * (0.012 + Math.random() * 0.028));
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.22));
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;

        const bp = ctx.createBiquadFilter();
        bp.type = "bandpass";
        bp.frequency.value = (850 + Math.random() * 1900) * this.speedRatio;
        bp.Q.value = 1.6;

        const g = ctx.createGain();
        g.gain.value = 0.04 + Math.random() * 0.09;

        const pan = ctx.createStereoPanner();
        pan.pan.value = Math.random() * 0.9 - 0.45;

        src.connect(bp);
        bp.connect(g);
        g.connect(pan);
        pan.connect(out);
        src.start(start);
      }

      schedule(triggerFireCrackle, (110 + Math.random() * 480) / this.speedRatio);
    };

    // 4. Slow, soft felt-piano minor-7th voicings (Am9 -> Fmaj7 -> Dm9 -> Em7)
    const chords = [
      [45, 52, 55, 59, 60],
      [41, 48, 52, 57, 60],
      [50, 57, 60, 64, 65],
      [40, 47, 50, 55, 59],
    ];
    let chordIdx = 0;

    const triggerFeltChord = () => {
      if (!session.isActive()) return;
      const t = ctx.currentTime;
      const notes = chords[chordIdx % chords.length];
      chordIdx++;

      notes.forEach((midi, idx) => {
        const start = t + idx * (0.075 / this.speedRatio);
        const dur = 5.4 / this.speedRatio;
        const baseHz = midiToHz(midi);

        const osc1 = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        osc1.type = "triangle";
        osc2.type = "sine";
        osc1.frequency.value = baseHz * this.speedRatio;
        osc2.frequency.value = baseHz * 1.0008 * this.speedRatio;
        trackVoice(osc1, baseHz);
        trackVoice(osc2, baseHz * 1.0008);

        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.setValueAtTime(760, start);
        lp.frequency.exponentialRampToValueAtTime(320, start + dur * 0.75);

        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, start);
        g.gain.linearRampToValueAtTime(0.052, start + 0.036);
        g.gain.exponentialRampToValueAtTime(0.0005, start + dur);

        const pan = ctx.createStereoPanner();
        pan.pan.value = (idx - 2) * 0.12;

        osc1.connect(lp);
        osc2.connect(lp);
        lp.connect(g);
        g.connect(pan);
        pan.connect(out);
        pan.connect(delaySend);

        osc1.start(start);
        osc2.start(start);
        osc1.stop(start + dur + 0.1);
        osc2.stop(start + dur + 0.1);
      });

      schedule(triggerFeltChord, (4800 + Math.random() * 800) / this.speedRatio);
    };

    schedule(triggerFireCrackle, 180);
    schedule(triggerFeltChord, 420);

    return buildHandle(delaySend, (ratio, t) => {
      roomHiss.playbackRate.setTargetAtTime(0.85 + 0.15 * ratio, t, 0.08);
    });
  }

  // =========================================================================
  // Live Peak Frequency Telemetry
  // =========================================================================
  getPeakFrequency() {
    if (!this.ctx || !this.analyser || !this.isPlaying) return null;
    this.analyser.getByteFrequencyData(this.freqData);

    let maxVal = 0;
    let maxIdx = 0;
    for (let i = 1; i < this.freqData.length; i++) {
      if (this.freqData[i] > maxVal) {
        maxVal = this.freqData[i];
        maxIdx = i;
      }
    }
    if (maxVal < 6) return null;
    const nyquist = this.ctx.sampleRate / 2;
    const hz = (maxIdx / this.freqData.length) * nyquist;
    return Math.round(hz);
  }
}
