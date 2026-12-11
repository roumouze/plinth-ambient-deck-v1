import { TRACKS } from "./tracks.js";

const REST_ANGLE = -6;
const OUTER_GROOVE_ANGLE = 33.5;
const INNER_GROOVE_ANGLE = 54.5;
const DROP_THRESHOLD_ANGLE = 23;

export class TurntableController {
  constructor({ audio, onStateChange, onThemeChange }) {
    this.audio = audio;
    this.onStateChange = onStateChange;
    this.onThemeChange = onThemeChange;

    // Elements
    this.plinthEl = document.getElementById("turntable-plinth");
    this.dropzoneEl = document.getElementById("platter-dropzone");
    this.rotorEl = document.getElementById("platter-rotor");
    this.vinylEl = document.getElementById("platter-vinyl");
    this.vinylLabelEl = document.getElementById("platter-vinyl-label");
    this.labelNumEl = document.getElementById("label-num");
    this.labelTitleEl = document.getElementById("label-title");
    this.vinylSheenEl = document.getElementById("vinyl-sheen");
    this.slipmatHintEl = document.getElementById("slipmat-hint");
    this.strobeLedEl = document.getElementById("strobe-led");

    this.armEl = document.getElementById("tonearm-arm");
    this.pivotBaseEl = this.armEl.parentElement;
    this.cradleEl = document.getElementById("tonearm-cradle");
    this.cueBtn = document.getElementById("cue-button");
    this.cueBtnText = document.getElementById("cue-button-text");
    this.ejectBtn = document.getElementById("eject-btn");

    this.codeEl = document.getElementById("plinth-track-code");
    this.titleEl = document.getElementById("plinth-track-title");
    this.dockEl = document.getElementById("sleeve-dock");

    this.ghostEl = document.getElementById("drag-vinyl-ghost");
    this.ghostLabelEl = document.getElementById("ghost-label");
    this.ghostNumEl = document.getElementById("ghost-num");
    this.ghostTitleEl = document.getElementById("ghost-title");

    // State
    this.loadedTrack = null;
    this.isNeedleDropped = false;
    this.isDraggingArm = false;
    this.baseRpm = 33.333;
    this.pitchPercent = 0;

    // Physics state
    this.platterAngle = 0;
    this.currentRpm = 0;

    this.armAngle = REST_ANGLE;
    this.targetArmAngle = REST_ANGLE;
    this.armVelocity = 0;

    // Spring settle state for vinyl drop
    this.discSpringPos = 0;
    this.discSpringVel = 0;
    this.discSpringActive = false;

    this._pendingAutoDrop = false;

    this._renderSleeves();
    this._bindArmEvents();
    this._bindButtons();
  }

  _renderSleeves() {
    this.dockEl.innerHTML = "";
    this.sleeveEls = new Map();

    TRACKS.forEach((track) => {
      const sleeve = document.createElement("div");
      sleeve.className = "record-sleeve";
      sleeve.tabIndex = 0;
      sleeve.role = "button";
      sleeve.setAttribute("aria-label", `Load ${track.code}`);
      sleeve.style.setProperty("--sleeve-accent", track.accentColor);

      sleeve.innerHTML = `
        <div class="sleeve-pocket" aria-hidden="true">
          <div class="sleeve-disc-peek"></div>
        </div>
        <div class="sleeve-jacket">
          <div class="sleeve-top">
            <span class="sleeve-num">${track.number}</span>
            <span class="sleeve-swatch" style="background:${track.accentColor}"></span>
          </div>
          <div>
            <div class="sleeve-title">${track.title}</div>
            <div class="sleeve-sub">${track.subtitle}</div>
          </div>
        </div>
      `;

      this._bindSleeveDragAndTap(sleeve, track);
      this.dockEl.appendChild(sleeve);
      this.sleeveEls.set(track.id, sleeve);
    });
  }

  _bindSleeveDragAndTap(sleeve, track) {
    let startX = 0;
    let startY = 0;
    let dragging = false;
    let activePointerId = null;

    const updateGhost = (x, y) => {
      this.ghostEl.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(1)`;
      const overPlatter = this._isPointOverPlatter(x, y);
      this.dropzoneEl.classList.toggle("drop-target", overPlatter);
    };

    const onPointerMove = (e) => {
      if (e.pointerId !== activePointerId) return;
      const dist = Math.hypot(e.clientX - startX, e.clientY - startY);
      if (!dragging && dist > 8) {
        dragging = true;
        this.ghostNumEl.textContent = track.number;
        this.ghostTitleEl.textContent = track.title;
        this.ghostEl.style.backgroundColor = track.vinylTint;
        this.ghostLabelEl.style.setProperty("--label-bg", track.labelBg);
        this.ghostLabelEl.style.setProperty("--label-fg", track.labelFg);
        this.ghostEl.classList.add("active");
      }
      if (dragging) {
        updateGhost(e.clientX, e.clientY);
      }
    };

    const onPointerUp = (e) => {
      if (e.pointerId !== activePointerId) return;
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      activePointerId = null;

      this.ghostEl.classList.remove("active");
      this.dropzoneEl.classList.remove("drop-target");

      if (dragging) {
        if (this._isPointOverPlatter(e.clientX, e.clientY)) {
          this.loadRecord(track);
        }
      } else {
        // Click / Tap-to-load
        this.loadRecord(track);
      }
      dragging = false;
    };

    sleeve.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      this.audio.ensureContext();
      activePointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      dragging = false;

      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("pointercancel", onPointerUp);
    });

    sleeve.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        this.audio.ensureContext();
        this.loadRecord(track);
      }
    });
  }

  _isPointOverPlatter(x, y) {
    const rect = this.dropzoneEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const radius = rect.width * 0.62;
    return Math.hypot(x - cx, y - cy) <= radius;
  }

  _bindArmEvents() {
    let startX = 0;
    let startY = 0;
    let moved = false;
    let activePointerId = null;

    const computeAngleFromPointer = (x, y) => {
      const rect = this.pivotBaseEl.getBoundingClientRect();
      const px = rect.left + rect.width / 2;
      const py = rect.top + rect.height / 2;
      const dx = x - px;
      const dy = y - py;
      // Arm points straight down (0, +1) at 0 deg; positive angle swings clockwise onto platter
      const deg = (Math.atan2(-dx, Math.max(24, dy)) * 180) / Math.PI;
      return Math.max(-12, Math.min(58, deg));
    };

    const onMove = (e) => {
      if (e.pointerId !== activePointerId) return;
      if (Math.hypot(e.clientX - startX, e.clientY - startY) > 5) {
        moved = true;
      }
      if (!this.isDraggingArm) return;
      const angle = computeAngleFromPointer(e.clientX, e.clientY);
      this.armAngle = angle;
      this.targetArmAngle = angle;
      this.armVelocity = 0;
    };

    const onUp = (e) => {
      if (e.pointerId !== activePointerId) return;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      activePointerId = null;
      this.isDraggingArm = false;
      this.armEl.classList.remove("lifted");

      if (!moved) {
        // Tap / Click on tonearm toggles play/rest
        this.toggleCue();
        return;
      }

      if (this.loadedTrack && this.armAngle >= DROP_THRESHOLD_ANGLE) {
        const clamped = Math.max(
          OUTER_GROOVE_ANGLE,
          Math.min(INNER_GROOVE_ANGLE, this.armAngle)
        );
        this.dropNeedle(clamped);
      } else {
        this.liftNeedle();
      }
    };

    this.armEl.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.preventDefault();
      this.audio.ensureContext();
      activePointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      moved = false;
      this.isDraggingArm = true;
      this._pendingAutoDrop = false;
      this.armEl.classList.add("lifted");

      // Lifting needle off groove immediately stops playback while dragging
      if (this.isNeedleDropped) {
        this._disengageAudioAndMotor();
      }

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    });

    this.armEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        this.audio.ensureContext();
        this.toggleCue();
      }
    });
  }

  _bindButtons() {
    this.cueBtn.addEventListener("click", () => {
      this.audio.ensureContext();
      this.toggleCue();
    });

    this.cradleEl.addEventListener("click", () => {
      this.audio.ensureContext();
      if (this.isNeedleDropped || this._pendingAutoDrop) {
        this.liftNeedle();
      } else if (this.loadedTrack) {
        this.cueAndDrop();
      }
    });

    // Clicking the loaded vinyl when arm is resting cues & drops the needle
    this.vinylEl.addEventListener("click", () => {
      if (!this.loadedTrack) return;
      this.audio.ensureContext();
      if (!this.isNeedleDropped && !this._pendingAutoDrop) {
        this.cueAndDrop();
      }
    });

    this.ejectBtn.addEventListener("click", () => {
      this.audio.ensureContext();
      this.ejectRecord();
    });
  }

  // =========================================================================
  // Record Loading, Needle Drop, Lift, & Eject
  // =========================================================================

  loadRecord(track) {
    if (this.loadedTrack && this.loadedTrack.id === track.id) {
      // If already loaded and resting, cue it for convenience
      if (!this.isNeedleDropped && !this._pendingAutoDrop) {
        this.cueAndDrop();
      }
      return;
    }

    // Lift needle gracefully before swapping vinyl
    if (this.isNeedleDropped || this._pendingAutoDrop) {
      this.liftNeedle(true);
    }

    this.loadedTrack = track;
    this.audio.playRecordLoadThud();

    // Update sleeve highlight
    this.sleeveEls.forEach((el, id) => {
      el.classList.toggle("is-loaded", id === track.id);
    });

    // Update vinyl disc visuals
    this.labelNumEl.textContent = track.number;
    this.labelTitleEl.textContent = track.title;
    this.vinylEl.style.backgroundColor = track.vinylTint;
    this.vinylLabelEl.style.setProperty("--label-bg", track.labelBg);
    this.vinylLabelEl.style.setProperty("--label-fg", track.labelFg);

    this.vinylEl.classList.add("loaded");
    this.vinylSheenEl.classList.add("visible");
    this.slipmatHintEl.style.opacity = "0";
    this.ejectBtn.hidden = false;
    this.cueBtn.disabled = false;

    this.codeEl.textContent = track.code;
    this.titleEl.textContent = "Drop tonearm onto groove to play";

    // Trigger spring settle physics
    this.discSpringPos = -0.095;
    this.discSpringVel = 0.85;
    this.discSpringActive = true;

    this._emitState();
  }

  ejectRecord() {
    if (!this.loadedTrack) return;
    if (this.isNeedleDropped || this._pendingAutoDrop) {
      this.liftNeedle();
    }

    this.audio.playSwitchClick();
    this.loadedTrack = null;

    this.sleeveEls.forEach((el) => el.classList.remove("is-loaded"));
    this.vinylEl.classList.remove("loaded");
    this.vinylSheenEl.classList.remove("visible");
    this.slipmatHintEl.style.opacity = "1";
    this.ejectBtn.hidden = true;
    this.cueBtn.disabled = true;

    this.codeEl.textContent = "NO DISC LOADED";
    this.titleEl.textContent = "Select or drag a record below";

    this.onThemeChange("studio");
    this._emitState();
  }

  toggleCue() {
    if (!this.loadedTrack) return;
    if (this.isNeedleDropped || this._pendingAutoDrop) {
      this.liftNeedle();
    } else {
      this.cueAndDrop();
    }
  }

  cueAndDrop() {
    if (!this.loadedTrack) return;
    this._pendingAutoDrop = true;
    this.targetArmAngle = OUTER_GROOVE_ANGLE + 1.5;
    this.armEl.classList.add("lifted");
    this.audio.playSwitchClick();
  }

  dropNeedle(angle = OUTER_GROOVE_ANGLE + 1.5) {
    if (!this.loadedTrack) return;
    this._pendingAutoDrop = false;
    this.isNeedleDropped = true;
    this.targetArmAngle = angle;

    this.armEl.classList.remove("lifted");
    this.armEl.classList.add("dropped");
    this.strobeLedEl.classList.add("active");
    this.cueBtn.classList.add("active");
    this.cueBtnText.textContent = "LIFT ARM";
    this.titleEl.textContent = this.loadedTrack.subtitle;

    // Trigger needle-drop pop, crackle, and fade in ambiance
    this.audio.playNeedleDropPop();
    this.audio.startTrack(this.loadedTrack.id);

    // Dynamic 1.2s theme transformation
    this.onThemeChange(this.loadedTrack.theme);
    this._emitState();
  }

  liftNeedle(silent = false) {
    this._pendingAutoDrop = false;
    const wasPlaying = this.isNeedleDropped;
    this._disengageAudioAndMotor();

    this.targetArmAngle = REST_ANGLE;
    if (wasPlaying && !silent) {
      this.audio.playNeedleLiftClick();
    }
    this.onThemeChange("studio");
    this._emitState();
  }

  _disengageAudioAndMotor() {
    this.isNeedleDropped = false;
    this.armEl.classList.remove("dropped");
    this.strobeLedEl.classList.remove("active");
    this.cueBtn.classList.remove("active");
    this.cueBtnText.textContent = "CUE ARM";
    if (this.loadedTrack) {
      this.titleEl.textContent = "Cued · Drop tonearm to play";
    }
    this.audio.stopTrack(false);
  }

  setSpeed(baseRpm, pitchPercent) {
    this.baseRpm = baseRpm;
    this.pitchPercent = pitchPercent;
  }

  _emitState() {
    if (!this.onStateChange) return;
    let state = "STANDBY";
    if (this.isNeedleDropped) state = "PLAYING";
    else if (this.loadedTrack) state = "CUED";
    this.onStateChange({ state, track: this.loadedTrack, rpm: this.currentRpm });
  }

  // =========================================================================
  // 60fps Physics Tick
  // =========================================================================
  update(dt) {
    // 1. Platter rotational inertia (spin-up & spin-down)
    const targetRpm = this.isNeedleDropped
      ? this.baseRpm * (1 + this.pitchPercent / 100)
      : 0;

    if (this.isNeedleDropped) {
      // Smooth motor torque spin-up
      const alpha = 1 - Math.exp(-dt * 4.2);
      this.currentRpm += (targetRpm - this.currentRpm) * alpha;
    } else {
      // Heavy platter rotational inertia spin-down
      const friction = 1 - Math.exp(-dt * 1.15);
      this.currentRpm += (0 - this.currentRpm) * friction;
      if (this.currentRpm < 0.04) this.currentRpm = 0;
    }

    if (this.currentRpm > 0) {
      this.platterAngle = (this.platterAngle + (this.currentRpm / 60) * 360 * dt) % 360;
      this.rotorEl.style.transform = `rotate(${this.platterAngle.toFixed(2)}deg)`;
    }

    // 2. Vinyl drop spring settle physics
    if (this.discSpringActive) {
      const k = 280;
      const d = 18;
      const force = -k * this.discSpringPos - d * this.discSpringVel;
      this.discSpringVel += force * dt;
      this.discSpringPos += this.discSpringVel * dt;

      const scale = 1 + this.discSpringPos;
      this.vinylEl.style.transform = `scale(${scale.toFixed(4)})`;

      if (Math.abs(this.discSpringPos) < 0.0006 && Math.abs(this.discSpringVel) < 0.002) {
        this.discSpringActive = false;
        this.vinylEl.style.transform = "scale(1)";
      }
    } else if (this.loadedTrack) {
      this.vinylEl.style.transform = "scale(1)";
    }

    // 3. Tonearm damped spring & groove tracking
    if (!this.isDraggingArm) {
      if (this.isNeedleDropped) {
        // Very slow realistic groove advance inward
        this.targetArmAngle = Math.min(
          INNER_GROOVE_ANGLE,
          this.targetArmAngle + dt * 0.045
        );
      }

      const stiffness = 195;
      const damping = 24;
      const diff = this.targetArmAngle - this.armAngle;
      const accel = stiffness * diff - damping * this.armVelocity;
      this.armVelocity += accel * dt;
      this.armAngle += this.armVelocity * dt;

      if (this._pendingAutoDrop && Math.abs(diff) < 1.4 && Math.abs(this.armVelocity) < 12) {
        this.dropNeedle(this.targetArmAngle);
      }
    }

    const wobble = this.isNeedleDropped
      ? Math.sin((this.platterAngle * Math.PI) / 180) * 0.12
      : 0;
    this.armEl.style.transform = `translate(-50%, 0) rotate(${(this.armAngle + wobble).toFixed(2)}deg)`;
    this.armEl.setAttribute("aria-valuenow", Math.round(((this.armAngle - REST_ANGLE) / (INNER_GROOVE_ANGLE - REST_ANGLE)) * 100));
  }
}
