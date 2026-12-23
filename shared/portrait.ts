import { fft } from './fft.js';

/** Points sampled along the pen route. */
export const SAMPLES = 32768;
/** How far N goes. By here the error is practically zero. */
export const MAX_N = 10000;
/** A portrait is already easy to recognise once its error is below 0.5%. */
export const GOOD_ERROR = 0.005;
/** Portraits live in a SIZE x SIZE square. */
export const SIZE = 1000;
/** Between these values of N the joins between separate strokes fade away: the pen "lifts" over them. */
export const JOINS_FADE = [128, 512] as const;

/** A portrait is one equation: z(t) = sum over k = -N..N of c_k e^(2 pi i k t). */
export interface Portrait {
  /** The first N whose error is below GOOD_ERROR. */
  n: number;
  /** c_k for k = -MAX_N..MAX_N, stored at index k + MAX_N. */
  re: Float64Array;
  im: Float64Array;
  /** What is left out: the energy of the route above MAX_N, in squared units. */
  tail: number;
  /** Joins between strokes as [first sample, length] pairs. */
  joins: [number, number][];
}

/** Turns a closed route into its equation, and finds the smallest N whose error is below `target`. */
export function analyse(x: Float64Array, y: Float64Array, joins: [number, number][], target = GOOD_ERROR): Portrait {
  const zr = x.slice(), zi = y.slice(), size = 2 * MAX_N + 1;
  fft(zr, zi, -1);
  const re = new Float64Array(size), im = new Float64Array(size);
  let tail = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const k = i <= SAMPLES / 2 ? i : i - SAMPLES, a = zr[i] / SAMPLES, b = zi[i] / SAMPLES;
    if (Math.abs(k) <= MAX_N) { re[k + MAX_N] = a; im[k + MAX_N] = b; } else tail += a * a + b * b;
  }
  const p: Portrait = { n: MAX_N, re, im, tail, joins };
  const { share } = errors(p);
  while (p.n > 1 && share[p.n - 1] < target) p.n--;
  return p;
}

/** For every N: RMS distance to the route in units, and the same as a share of the route's spread. */
export function errors(p: Portrait): { rms: Float64Array; share: Float64Array } {
  const rms = new Float64Array(MAX_N + 1);
  let s = p.tail;
  for (let k = MAX_N; k >= 0; k--) {
    rms[k] = Math.sqrt(s);
    if (k) s += p.re[MAX_N + k] ** 2 + p.im[MAX_N + k] ** 2 + p.re[MAX_N - k] ** 2 + p.im[MAX_N - k] ** 2;
  }
  const spread = rms[0] || 1;
  return { rms, share: rms.map(v => v / spread) };
}

/** Evaluates the equation with N harmonics at evenly spaced times. `samples` is a power of two above 2N. */
export function curve(p: Portrait, n: number, samples = SAMPLES): { x: Float64Array; y: Float64Array } {
  const x = new Float64Array(samples), y = new Float64Array(samples);
  for (let k = -n; k <= n; k++) {
    const i = (k + samples) % samples;
    x[i] = p.re[k + MAX_N]; y[i] = p.im[k + MAX_N];
  }
  fft(x, y, 1);
  return { x, y };
}

export function joinMask(p: Portrait): Uint8Array {
  const m = new Uint8Array(SAMPLES);
  for (const [a, l] of p.joins) for (let i = a; i < a + l; i++) m[i % SAMPLES] = 1;
  return m;
}

/* Binary format, little endian:
   "FP2\0" | n u16 | joins u16 | tail f32 | c_0 2xf32 | joins 2xu16 each | blocks of 40 harmonics.
   A block is a scale (f32), then re,im of +k and -k. Terms above WIDE are tiny, so one byte each is plenty; the rest get two. */
const BLOCK = 40, WIDE = 1000, HEAD = 20, BLOCKS = MAX_N / BLOCK, MAX_JOINS = 4000;
const BODY = BLOCKS * 4 + WIDE * 8 + (MAX_N - WIDE) * 4;
export const MAX_BYTES = HEAD + MAX_JOINS * 4 + BODY;

export function encode(p: Portrait): Uint8Array {
  const out = new Uint8Array(HEAD + p.joins.length * 4 + BODY), d = new DataView(out.buffer);
  out.set([70, 80, 50, 0]);
  d.setUint16(4, p.n, true); d.setUint16(6, p.joins.length, true); d.setFloat32(8, p.tail, true);
  d.setFloat32(12, p.re[MAX_N], true); d.setFloat32(16, p.im[MAX_N], true);
  let o = HEAD;
  for (const [a, l] of p.joins) { d.setUint16(o, a, true); d.setUint16(o + 2, l, true); o += 4; }
  for (let b = 0; b < BLOCKS; b++) {
    const v: number[] = [], wide = b * BLOCK < WIDE, top = wide ? 32767 : 127;
    for (let k = b * BLOCK + 1; k <= (b + 1) * BLOCK; k++) v.push(p.re[MAX_N + k], p.im[MAX_N + k], p.re[MAX_N - k], p.im[MAX_N - k]);
    const scale = Math.max(...v.map(Math.abs), 1e-12) / top;
    d.setFloat32(o, scale, true); o += 4;
    for (const q of v) { const i = Math.max(-top, Math.min(top, Math.round(q / scale))); if (wide) { d.setInt16(o, i, true); o += 2; } else d.setInt8(o++, i); }
  }
  return out;
}

/** Reads the binary format. Throws on anything malformed, so it doubles as validation on the server.
    `upTo` skips the harmonics above it. */
export function decode(bytes: Uint8Array, upTo = MAX_N): Portrait {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < HEAD || bytes[0] !== 70 || bytes[1] !== 80 || bytes[2] !== 50 || bytes[3] !== 0) throw new Error('Not a portrait');
  const n = d.getUint16(4, true), count = d.getUint16(6, true), tail = d.getFloat32(8, true);
  if (n < 1 || n > MAX_N || count > MAX_JOINS || !(tail >= 0 && tail < SIZE * SIZE)) throw new Error('Bad header');
  if (bytes.length !== HEAD + count * 4 + BODY) throw new Error('Bad length');
  const re = new Float64Array(2 * MAX_N + 1), im = new Float64Array(2 * MAX_N + 1), joins: [number, number][] = [];
  const num = (v: number) => { if (!Number.isFinite(v) || Math.abs(v) > 2 * SIZE) throw new Error('Bad number'); return v; };
  re[MAX_N] = num(d.getFloat32(12, true)); im[MAX_N] = num(d.getFloat32(16, true));
  let o = HEAD;
  for (let i = 0; i < count; i++, o += 4) {
    const a = d.getUint16(o, true), l = d.getUint16(o + 2, true);
    if (a >= SAMPLES || l > SAMPLES) throw new Error('Bad join');
    joins.push([a, l]);
  }
  for (let b = 0; b * BLOCK < upTo; b++) {
    const scale = d.getFloat32(o, true), wide = b * BLOCK < WIDE; o += 4;
    num(scale * (wide ? 32767 : 127));
    const next = () => { const v = (wide ? d.getInt16(o, true) : d.getInt8(o)) * scale; o += wide ? 2 : 1; return v; };
    for (let k = b * BLOCK + 1; k <= (b + 1) * BLOCK; k++) { re[MAX_N + k] = next(); im[MAX_N + k] = next(); re[MAX_N - k] = next(); im[MAX_N - k] = next(); }
  }
  return { n, re, im, tail, joins };
}
