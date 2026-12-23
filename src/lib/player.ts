import { curve, joinMask, JOINS_FADE, MAX_N, SAMPLES, SIZE, type Portrait } from '../../shared/portrait.js';

const CIRCLES = 36, RUN_SECONDS = 16, TRACE_SECONDS = 24, FADE_SECONDS = 0.9;
/** Room around the portrait, in CSS pixels, so the circles are not cut off. Matches `.drawing canvas` in style.css. */
const PAD = 20;

/**
 * Draws a portrait on a canvas from its equation, in one of two ways:
 * `run` raises N from 1 to MAX_N so the picture sharpens, and `trace` follows the pen and its circles once around at the current N.
 */
export class Player {
  n = MAX_N;
  mode: 'still' | 'run' | 'trace' = 'still';
  /** Called whenever N or the mode changes. */
  onchange = () => {};
  /** Every k except 0, largest circle first. */
  readonly order: number[];
  private g: CanvasRenderingContext2D;
  private ink = document.createElement('canvas');
  private ig = this.ink.getContext('2d')!;
  private joins: Uint8Array;
  private x!: Float64Array;
  private y!: Float64Array;
  private t = 1;            // 0..1 along the line; 1 means all of it is drawn
  private drawn = -1;       // how many points are already on the ink layer
  private fade = 0;         // how visible the circles are
  private last = 0;
  private raf = 0;
  private colour = { ink: '#000', pen: '#f00' };
  private watch: ResizeObserver;

  constructor(private canvas: HTMLCanvasElement, private p: Portrait) {
    this.g = canvas.getContext('2d')!;
    this.joins = joinMask(p);
    const size = Float64Array.from(p.re, (v, i) => Math.hypot(v, p.im[i]));
    this.order = Array.from({ length: 2 * MAX_N + 1 }, (_, i) => i - MAX_N).filter(k => k).sort((a, b) => size[b + MAX_N] - size[a + MAX_N]);
    this.compute();
    this.watch = new ResizeObserver(() => { this.drawn = -1; this.draw(); });
    this.recolour();
    this.watch.observe(canvas);
  }

  /** Sets N by hand, which stops a run but not a trace. */
  setN(n: number) {
    if (this.mode === 'run') this.mode = 'still';
    this.n = Math.max(1, Math.min(MAX_N, Math.round(n) || 1));
    this.compute(); this.draw(); this.onchange();
  }
  run() {
    if (this.n >= MAX_N) { this.n = 1; this.compute(); }
    this.t = 1; this.fade = 0; this.drawn = -1; this.start('run');
  }
  trace() { this.t = 0; this.fade = 1; this.drawn = -1; this.start('trace'); }
  /** Stops whatever is moving and shows the whole picture at the current N. */
  stop() { this.mode = 'still'; this.t = 1; this.fade = 0; this.compute(); this.draw(); this.onchange(); }
  recolour() {
    const s = getComputedStyle(this.canvas);
    this.colour = { ink: s.getPropertyValue('--ink').trim(), pen: s.getPropertyValue('--pen').trim() };
    this.drawn = -1; this.draw();
  }
  destroy() { this.mode = 'still'; cancelAnimationFrame(this.raf); this.watch.disconnect(); }

  private start(mode: 'run' | 'trace') {
    this.mode = mode; this.last = performance.now();
    cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(this.tick);
    this.onchange();
  }

  private compute() {
    // A simple curve needs few points, and a moving picture can do with fewer than a still one. This keeps the run smooth on phones.
    const moving = this.mode === 'run' && this.n > 500 && this.n < MAX_N;
    let samples = moving ? 8192 : 2048;
    while (samples < (moving ? 2.5 : 16) * this.n && samples < SAMPLES) samples *= 2;
    ({ x: this.x, y: this.y } = curve(this.p, this.n, samples));
    this.drawn = -1;
  }

  private tick = (now: number) => {
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    if (this.mode === 'run') {
      // Equal time for every doubling of N: most of the change happens early on.
      const before = this.n;
      this.exact = Math.min(MAX_N, Math.max(before, this.exact >= before && this.exact < before + 1 ? this.exact : before) * MAX_N ** (dt / RUN_SECONDS));
      this.n = Math.floor(this.exact);
      if (this.n !== before) this.compute();
      if (this.n >= MAX_N) this.mode = 'still';
      if (this.n !== before) this.onchange();
    } else if (this.mode === 'trace') {
      this.t = Math.min(1, this.t + dt / TRACE_SECONDS);
      if (this.t >= 1) { this.mode = 'still'; this.onchange(); }
    } else this.fade = Math.max(0, this.fade - dt / FADE_SECONDS);
    this.draw();
    if (this.mode !== 'still' || this.fade > 0) this.raf = requestAnimationFrame(this.tick);
  };
  private exact = 1;        // N before rounding, so slow growth is not lost between frames

  private draw() {
    const { canvas, ink, g, ig, x, y, joins } = this, r = Math.min(devicePixelRatio || 1, 2), w = Math.round(canvas.clientWidth * r), M = x.length, skip = SAMPLES / M;
    if (!w) return;
    if (canvas.width !== w || canvas.height !== w) { canvas.width = canvas.height = ink.width = ink.height = w; this.drawn = -1; }
    const pad = PAD * r, s = (w - 2 * pad) / SIZE, end = Math.min(M, Math.floor(this.t * M)), px = r / s;
    // The line has its own layer, so while tracing each frame only adds what is new.
    if (this.drawn < 0 || this.drawn > end) { ig.setTransform(1, 0, 0, 1, 0, 0); ig.clearRect(0, 0, w, w); this.drawn = 0; }
    if (end > this.drawn) {
      ig.setTransform(s, 0, 0, s, pad, pad); ig.strokeStyle = this.colour.ink; ig.lineWidth = Math.max(1.15 * px, 2.2); ig.lineCap = ig.lineJoin = 'round';
      const [a, b] = JOINS_FADE, joined = Math.max(0, Math.min(1, Math.log2(b / this.n) / Math.log2(b / a)));
      for (const kind of joined > 0 && joined < 1 ? [0, 1] : [0]) {
        ig.globalAlpha = kind ? joined : 1;
        ig.beginPath();
        for (let i = this.drawn, up = true; i <= end; i++) {
          const j = i % M;
          if (up) ig.moveTo(x[j], y[j]); else ig.lineTo(x[j], y[j]);
          up = joined < 1 && joins[j * skip] !== kind;
        }
        ig.stroke();
      }
      this.drawn = end;
    }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, w, w); g.drawImage(ink, 0, 0);
    if (this.fade <= 0) return;

    const i = end % M, { re, im } = this.p, pts: [number, number][] = [[re[MAX_N], im[MAX_N]]];
    g.setTransform(s, 0, 0, s, pad, pad); g.strokeStyle = g.fillStyle = this.colour.pen; g.lineWidth = px;
    let [a, b] = pts[0], shown = 0;
    g.globalAlpha = 0.45 * this.fade;
    for (const k of this.order) {
      if (Math.abs(k) > this.n) continue;
      const u = re[k + MAX_N], v = im[k + MAX_N], q = (2 * Math.PI * k * i) / M, c = Math.cos(q), d = Math.sin(q), R = Math.hypot(u, v);
      if (R / px > 0.7) { g.beginPath(); g.arc(a, b, R, 0, 2 * Math.PI); g.stroke(); }
      a += u * c - v * d; b += u * d + v * c; pts.push([a, b]);
      if (++shown === CIRCLES) break;
    }
    pts.push([x[i], y[i]]);                          // all the smaller circles together make up this last step
    g.globalAlpha = this.fade; g.lineWidth = 1.6 * px; g.beginPath();
    pts.forEach((p, j) => (j ? g.lineTo(...p) : g.moveTo(...p))); g.stroke();
    g.beginPath(); g.arc(x[i], y[i], 3.5 * px, 0, 2 * Math.PI); g.fill();
  }
}
