import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyse, curve, decode, encode, errors, GOOD_ERROR, joinMask, MAX_N, SAMPLES } from '../shared/portrait.js';
import { buildRoute, thin } from '../src/lib/route.js';

const W = 256;
const canvas = (draw: (dot: (x: number, y: number) => void) => void) => {
  const m = new Uint8Array(W * W);
  draw((x, y) => { for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) m[(Math.round(y) + a) * W + Math.round(x) + b] = 1; });
  return m;
};
const ring = (dot: (x: number, y: number) => void, cx: number, cy: number, r: number) => { for (let a = 0; a < 6.3; a += 0.005) dot(cx + r * Math.cos(a), cy + r * Math.sin(a)); };
const line = (dot: (x: number, y: number) => void, ax: number, ay: number, bx: number, by: number) => { for (let t = 0; t <= 1; t += 0.002) dot(ax + (bx - ax) * t, ay + (by - ay) * t); };
const face = () => canvas(d => { ring(d, 128, 128, 90); ring(d, 95, 105, 12); ring(d, 160, 105, 12); line(d, 90, 170, 165, 170); line(d, 128, 38, 128, 90); });

describe('route', () => {
  it('covers every stroke with one closed line', () => {
    const m = face(); thin(m, W);
    const lines = [...m.keys()].filter(i => m[i]), r = buildRoute(m, W, () => 5, () => 4);
    expect(r.strokes).toBe(4);
    const near = new Set<number>();
    for (let i = 0; i < SAMPLES; i++) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) near.add((Math.round((r.y[i] * W) / 1000 - 0.5) + a) * W + Math.round((r.x[i] * W) / 1000 - 0.5) + b);
    expect(lines.filter(i => m[i] && !near.has(i))).toHaveLength(0);
    const steps = Array.from({ length: SAMPLES }, (_, i) => Math.hypot(r.x[(i + 1) % SAMPLES] - r.x[i], r.y[(i + 1) % SAMPLES] - r.y[i]));
    expect(Math.max(...steps)).toBeLessThan((r.length / SAMPLES) * 1.01);
  });
  it('marks the joins between strokes, going there and back', () => {
    const m = face(); thin(m, W);
    // Four strokes need three joins, each travelled twice. Two trips in a row count as one marked stretch.
    const r = buildRoute(m.slice(), W, () => 5, () => 4), step = r.length / SAMPLES;
    expect(r.joins.length).toBeGreaterThanOrEqual(3); expect(r.joins.length).toBeLessThanOrEqual(6);
    expect(r.joins.reduce((s, j) => s + j[1], 0) * step).toBeGreaterThan(2 * 3 * 4);
    expect(buildRoute(m.slice(), W, () => 5, () => 999).joins).toHaveLength(0);
  });
  it('drops specks and refuses an empty page', () => {
    const m = canvas(d => { ring(d, 128, 128, 60); line(d, 20, 20, 24, 20); }); thin(m, W);
    expect(buildRoute(m, W, () => 20, () => 4).strokes).toBe(1);
    expect(() => buildRoute(new Uint8Array(W * W), W, () => 5, () => 4)).toThrow(/clear lines/);
  });
});

describe('equation', () => {
  const m = face(); thin(m, W);
  const r = buildRoute(m, W, () => 5, () => 4), p = analyse(r.x, r.y, r.joins);
  const distance = (n: number) => { const c = curve(p, n); let s = 0; for (let i = 0; i < SAMPLES; i++) s += (c.x[i] - r.x[i]) ** 2 + (c.y[i] - r.y[i]) ** 2; return Math.sqrt(s / SAMPLES); };
  it('reports the error it really has', () => { for (const n of [1, 5, 20, p.n, MAX_N]) expect(errors(p).rms[n]).toBeCloseTo(distance(n), 6); });
  it('finds the first N with less than 0.5% error', () => {
    const spread = distance(0);
    expect(distance(p.n) / spread).toBeLessThan(GOOD_ERROR);
    expect(distance(p.n - 1) / spread).toBeGreaterThanOrEqual(GOOD_ERROR);
  });
  it('is practically exact at the largest N', () => { expect(distance(MAX_N) / distance(0)).toBeLessThan(0.0001); });
  it('survives being saved', () => {
    const q = decode(encode(p)), a = curve(p, MAX_N), b = curve(q, MAX_N);
    expect(q.n).toBe(p.n); expect(q.joins).toEqual(p.joins); expect(joinMask(q)).toEqual(joinMask(p));
    expect(Math.max(...a.x.map((v, i) => Math.hypot(v - b.x[i], a.y[i] - b.y[i])))).toBeLessThan(0.05);
  });
  it('rejects anything that is not a portrait', () => {
    const good = new Uint8Array(readFileSync('public/example.bin'));
    expect(decode(good).n).toBeGreaterThan(100);
    expect(() => decode(good.slice(0, -1))).toThrow(); expect(() => decode(new Uint8Array(50))).toThrow();
    const bad = good.slice(); new DataView(bad.buffer).setFloat32(12, NaN, true); expect(() => decode(bad)).toThrow();
  });
});

it('moves the pen slower where the picture needs more precision', () => {
  const m = face(); thin(m, W);
  const eye = (x: number, y: number) => Math.hypot(x - 95, y - 105) < 20, build = (pace: number) => buildRoute(m.slice(), W, () => 5, () => 4, (x, y) => (eye(x, y) ? pace : 1));
  const inEye = (r: ReturnType<typeof build>) => r.x.filter((x, i) => eye((x * W) / 1000, (r.y[i] * W) / 1000)).length;
  expect(inEye(build(3))).toBeGreaterThan(2 * inEye(build(1)));
  expect(build(3).length).toBeCloseTo(build(1).length, 3);
});
