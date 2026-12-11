/**
 * Barely-there 60fps background canvas layer that adapts to each record's world:
 * - kyoto-rain: ultra-minimal thin vertical rain streaks (opacity ~0.12)
 * - late-shift-subway: crisp Swiss-grid hairline aesthetic + subtle passing rail markers
 * - desert-observatory: drifting dust-mote / starlight particles
 * - analog-library: gentle warm dust/ember motes floating inside dark forest ink
 */

export class AmbientCanvas {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.theme = "studio";
    this.opacity = 0;
    this.targetOpacity = 0;
    this.width = 0;
    this.height = 0;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.rainDrops = [];
    this.particles = [];
    this.railOffset = 0;

    this._resize();
    window.addEventListener("resize", () => this._resize());
    this._seedEntities();
  }

  _resize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  _seedEntities() {
    this.rainDrops = Array.from({ length: 48 }, () => ({
      x: Math.random() * 1920,
      y: Math.random() * 1080,
      len: 18 + Math.random() * 44,
      speed: 260 + Math.random() * 240,
      alpha: 0.35 + Math.random() * 0.65,
    }));

    this.particles = Array.from({ length: 44 }, () => ({
      x: Math.random() * 1920,
      y: Math.random() * 1080,
      r: 0.7 + Math.random() * 1.4,
      vx: (Math.random() - 0.5) * 10,
      vy: -4 - Math.random() * 10,
      phase: Math.random() * Math.PI * 2,
    }));
  }

  setTheme(theme) {
    if (this.theme === theme) return;
    this.theme = theme;
    this.targetOpacity = theme === "studio" ? 0 : 1;
  }

  update(dt, speedRatio = 1) {
    // Smooth 1.2s ease-like opacity fade
    const fadeRate = 1 - Math.exp(-dt * 2.4);
    this.opacity += (this.targetOpacity - this.opacity) * fadeRate;

    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);
    if (this.opacity < 0.005) return;

    ctx.save();

    if (this.theme === "kyoto-rain") {
      this._drawRain(ctx, dt, speedRatio);
    } else if (this.theme === "late-shift-subway") {
      this._drawSwissGrid(ctx, dt, speedRatio);
    } else if (this.theme === "desert-observatory") {
      this._drawStarlightDust(ctx, dt, speedRatio, "rgba(226, 168, 107, 0.22)");
    } else if (this.theme === "analog-library") {
      this._drawStarlightDust(ctx, dt, speedRatio * 0.65, "rgba(214, 211, 196, 0.14)");
    }

    ctx.restore();
  }

  _drawRain(ctx, dt, speedRatio) {
    // Thin vertical rain streaks at 0.12 opacity
    ctx.globalAlpha = 0.12 * this.opacity;
    ctx.strokeStyle = "#d4d8df";
    ctx.lineWidth = 1;

    for (const d of this.rainDrops) {
      d.y += d.speed * speedRatio * dt;
      if (d.y > this.height + d.len) {
        d.y = -d.len;
        d.x = Math.random() * this.width;
      }
      const x = d.x % this.width;
      ctx.globalAlpha = 0.12 * this.opacity * d.alpha;
      ctx.beginPath();
      ctx.moveTo(x, d.y);
      ctx.lineTo(x, d.y + d.len);
      ctx.stroke();
    }
  }

  _drawSwissGrid(ctx, dt, speedRatio) {
    const step = 72;
    this.railOffset = (this.railOffset + dt * 28 * speedRatio) % step;

    ctx.globalAlpha = 0.075 * this.opacity;
    ctx.strokeStyle = "#18181b";
    ctx.lineWidth = 1;

    // Crisp horizontal Swiss grid lines
    for (let y = 0; y < this.height; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, Math.round(y) + 0.5);
      ctx.lineTo(this.width, Math.round(y) + 0.5);
      ctx.stroke();
    }

    // Drifting vertical transit pillars
    for (let x = -this.railOffset; x < this.width; x += step) {
      ctx.beginPath();
      ctx.moveTo(Math.round(x) + 0.5, 0);
      ctx.lineTo(Math.round(x) + 0.5, this.height);
      ctx.stroke();
    }
  }

  _drawStarlightDust(ctx, dt, speedRatio, color) {
    ctx.fillStyle = color;
    for (const p of this.particles) {
      p.phase += dt * 1.1;
      p.x += (p.vx + Math.sin(p.phase) * 4) * dt * speedRatio;
      p.y += p.vy * dt * speedRatio;

      if (p.y < -10) p.y = this.height + 10;
      if (p.x < -10) p.x = this.width + 10;
      if (p.x > this.width + 10) p.x = -10;

      const twinkle = 0.45 + 0.55 * Math.sin(p.phase * 1.6);
      ctx.globalAlpha = this.opacity * twinkle;
      ctx.beginPath();
      ctx.arc(p.x % (this.width + 20), p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
