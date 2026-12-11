/**
 * Tactile Rotary Knobs (vertical drag, wheel, keyboard, double-click reset)
 * and 33 / 45 RPM Rocker Switch.
 */

export class RotaryKnob {
  constructor(el, { min = 0, max = 100, value = 50, step = 1, onChange }) {
    this.el = el;
    this.capEl = el.querySelector(".knob-cap");
    this.min = min;
    this.max = max;
    this.value = value;
    this.defaultValue = value;
    this.step = step;
    this.onChange = onChange;

    this._bindEvents();
    this._render();
  }

  setValue(val, silent = false) {
    const clamped = Math.max(this.min, Math.min(this.max, val));
    const snapped = Math.round(clamped / this.step) * this.step;
    this.value = Number(snapped.toFixed(4));
    this._render();
    if (!silent && this.onChange) {
      this.onChange(this.value, this.getNormalized());
    }
  }

  getNormalized() {
    return (this.value - this.min) / (this.max - this.min);
  }

  _render() {
    const norm = this.getNormalized();
    const angleDeg = -135 + norm * 270;
    this.capEl.style.transform = `rotate(${angleDeg.toFixed(1)}deg)`;
    this.el.setAttribute("aria-valuenow", String(this.value));
  }

  _bindEvents() {
    let startY = 0;
    let startNorm = 0;
    let pointerId = null;

    const onMove = (e) => {
      if (e.pointerId !== pointerId) return;
      const dy = startY - e.clientY;
      // 150px vertical drag covers full 270-deg sweep
      const deltaNorm = dy / 150;
      const nextNorm = Math.max(0, Math.min(1, startNorm + deltaNorm));
      const nextVal = this.min + nextNorm * (this.max - this.min);
      this.setValue(nextVal);
    };

    const onUp = (e) => {
      if (e.pointerId !== pointerId) return;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      pointerId = null;
      document.body.style.cursor = "";
    };

    this.el.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.preventDefault();
      pointerId = e.pointerId;
      startY = e.clientY;
      startNorm = this.getNormalized();
      document.body.style.cursor = "ns-resize";

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    });

    this.el.addEventListener("dblclick", () => {
      this.setValue(this.defaultValue);
    });

    this.el.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const dir = e.deltaY < 0 ? 1 : -1;
        this.setValue(this.value + dir * this.step * 2);
      },
      { passive: false }
    );

    this.el.addEventListener("keydown", (e) => {
      if (e.key === "ArrowUp" || e.key === "ArrowRight") {
        e.preventDefault();
        this.setValue(this.value + this.step * 2);
      } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
        e.preventDefault();
        this.setValue(this.value - this.step * 2);
      } else if (e.key === "Home") {
        e.preventDefault();
        this.setValue(this.defaultValue);
      }
    });
  }
}

export class RpmSwitch {
  constructor(el, { onChange }) {
    this.el = el;
    this.is45 = false;
    this.onChange = onChange;
    this.opts = Array.from(el.querySelectorAll(".rpm-opt"));

    this.el.addEventListener("click", () => {
      this.is45 = !this.is45;
      this._render();
      if (this.onChange) {
        this.onChange(this.getRpm());
      }
    });

    this._render();
  }

  getRpm() {
    return this.is45 ? 45.0 : 33.333;
  }

  _render() {
    this.el.setAttribute("aria-checked", this.is45 ? "true" : "false");
    this.opts.forEach((opt) => {
      const target = opt.dataset.rpm === "45";
      opt.classList.toggle("active", target === this.is45);
    });
  }
}
