import type { Face, Person, Pt } from './face.js';

/** Side of the square the pen route is traced in. */
export const GRID = 1024;

const sample = (a: ArrayLike<number>, w: number, h: number, u: number, v: number) => {
  const x = Math.max(0, Math.min(w - 1.001, u * w - 0.5)), y = Math.max(0, Math.min(h - 1.001, v * h - 0.5)), i = x | 0, j = y | 0, f = x - i, g = y - j, o = j * w + i;
  return (a[o] * (1 - f) + a[o + 1] * f) * (1 - g) + (a[o + w] * (1 - f) + a[o + w + 1] * f) * g;
};

/** Smooth curve through points, called back at sub-pixel steps. */
function along(p: Pt[], f: (x: number, y: number) => void) {
  for (let i = 0; i + 1 < p.length; i++) {
    const loop = p[0][0] === p.at(-1)![0] && p[0][1] === p.at(-1)![1], a = p[i - 1] ?? (loop ? p.at(-2)! : p[i]), b = p[i], c = p[i + 1], d = p[i + 2] ?? (loop ? p[1] : c);
    const s = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) * GRID * 2) + 1;
    for (let k = 0; k < s; k++) {
      const t = k / s, q = (n: 0 | 1) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t * t);
      f(q(0), q(1));
    }
  }
}

/** Three box blurs, close enough to a Gaussian. */
function blur(a: Float32Array, w: number, r: number): Float32Array {
  const h = a.length / w;
  for (let pass = 0; pass < 6; pass++) {
    const out = new Float32Array(a.length), d = pass % 2 ? w : 1;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) { const c = d === 1 ? Math.max(0, Math.min(w - 1, x + k)) : x, e = d === 1 ? y : Math.max(0, Math.min(h - 1, y + k)); s += a[e * w + c]; }
      out[y * w + x] = s / (2 * r + 1);
    }
    a = out;
  }
  return a;
}

const inside = (p: Pt[], x: number, y: number) => {
  let r = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) r = !r;
  return r;
};

/** Combines the model's drawing with the face's own geometry into black-or-white strokes. `focus` is 1 on the face and 2 around the eyes and mouth. */
export function strokes(gray: ArrayLike<number>, size: number, face: Face | null, person: Person | null, detail = 1): { mask: Uint8Array; focus: Uint8Array } {
  const G = GRID, ink = new Float32Array(G * G), mask = new Uint8Array(G * G), focus = new Uint8Array(G * G);
  const b = face?.box, cx = b ? b.x + b.w / 2 : 0.5, cy = b ? b.y + b.h / 2 : 0.5;
  for (let y = 2; y < G - 2; y++) for (let x = 2; x < G - 2; x++) {
    const u = (x + 0.5) / G, v = (y + 0.5) / G;
    if (person && sample(person.mask, person.w, person.h, u, v) < 0.25) continue;
    ink[y * G + x] = 1 - sample(gray, size, size, u, v);
    if (b && ((u - cx) / (b.w * 0.56)) ** 2 + ((v - cy) / (b.h * 0.56)) ** 2 < 1) focus[y * G + x] = 1;
  }

  // Two thresholds: strong ink starts a stroke, weaker ink connected to it continues it.
  const stack: number[] = [];
  for (let i = 0; i < ink.length; i++) if (ink[i] > (focus[i] ? 0.36 : 0.4) / detail) { mask[i] = 1; stack.push(i); }
  while (stack.length) {
    const i = stack.pop()!;
    for (const d of [1, -1, G, -G]) if (!mask[i + d] && ink[i + d] > (focus[i] ? 0.2 : 0.22) / detail) { mask[i + d] = 1; stack.push(i + d); }
  }

  if (person) {
    // Where the model left a gap, finish the outline of the person with the edge of the cut-out.
    const G4 = G / 4, soft = blur(Float32Array.from({ length: G4 * G4 }, (_, i) => sample(person.mask, person.w, person.h, ((i % G4) + 0.5) / G4, (((i / G4) | 0) + 0.5) / G4)), G4, 3);
    const edge: number[] = [], gap = 18, taken = mask.slice();
    for (let y = 6; y < G - 6; y++) for (let x = 6; x < G - 6; x++) {
      const at = (a: number, c: number) => sample(soft, G4, G4, (a + 0.5) / G, (c + 0.5) / G) > 0.5, v = at(x, y);
      if (v !== at(x + 1, y) || v !== at(x, y + 1)) edge.push(y * G + x);
    }
    search: for (const i of edge) {
      const x = i % G, y = (i / G) | 0;
      for (let r = 0; r <= gap; r += 2) for (let a = 0; a < 16; a++) {
        const c = Math.round(x + r * Math.cos((a * Math.PI) / 8)), d = Math.round(y + r * Math.sin((a * Math.PI) / 8));
        if (c > 0 && d > 0 && c < G && d < G && taken[d * G + c]) continue search;
      }
      mask[i] = mask[i + 1] = mask[i + G] = 1;
    }
  }

  if (face) {
    // Eyes and lips decide whether a portrait looks like someone, so draw them from the landmarks.
    const pen: number[] = [], put = (x: number, y: number) => { const i = Math.round(y * G - 0.5) * G + Math.round(x * G - 0.5); if (i > G && i < G * G - G) pen.push(i); };
    face.eyes.forEach((eye, e) => {
      const open = Math.abs(eye[4][1] - eye[12][1]) / Math.hypot(eye[0][0] - eye[8][0], eye[0][1] - eye[8][1]);
      if (open < 0.08) { along(eye.slice(0, 9), put); return; }
      along(eye, put);
      const { c, r } = face.irises[e];
      for (const k of r * G > 11 ? [1, 0.42] : [0.85]) for (let a = 0; a < 2 * Math.PI; a += 0.01) { const x = c[0] + r * k * Math.cos(a), y = c[1] + r * k * Math.sin(a); if (inside(eye, x, y)) put(x, y); }
    });
    face.lips.forEach((lip, i) => { if (i < 2 || Math.abs(face.lips[1][5][1] - face.lips[2][5][1]) > 0.012) along(lip, put); });
    // Eyebrows become one zigzag between their upper and lower edges.
    const brow: number[] = [], pen2 = pen.length;
    for (const b of face.brows) {
      const top = b.slice(0, 5), low = [b[9], b[8], b[7], b[6], b[5]], lerp = (p: Pt[], t: number): Pt => { const i = Math.min(3, Math.floor(t * 4)), f = t * 4 - i; return [p[i][0] + (p[i + 1][0] - p[i][0]) * f, p[i][1] + (p[i + 1][1] - p[i][1]) * f]; };
      const steps = Math.max(6, Math.round((Math.hypot(b[4][0] - b[0][0], b[4][1] - b[0][1]) * G) / 11)), zig: Pt[] = [];
      for (let i = 0; i <= steps; i++) { const t = i / steps, p = lerp(top, t), q = lerp(low, Math.min(1, t + 0.04)); zig.push(i % 2 ? [p[0] * 0.9 + q[0] * 0.1, p[1] * 0.9 + q[1] * 0.1] : [p[0] * 0.15 + q[0] * 0.85, p[1] * 0.15 + q[1] * 0.85]); }
      for (let i = 0; i < steps; i++) along([zig[i], zig[i + 1]], put);
      for (let i = 0; i < mask.length; i++) if (mask[i] && focus[i] && inside(b, ((i % G) + 0.5) / G, (((i / G) | 0) + 0.5) / G)) mask[i] = 0;
    }
    brow.push(...pen.splice(pen2));
    for (const i of brow) for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) mask[i + y * G + x] = 0;
    // Clear the model's version of the same lines so nothing is drawn twice.
    const clear = Math.max(4, Math.round(b!.w * G * 0.022));
    for (const i of pen) for (let y = -clear; y <= clear; y++) for (let x = -clear; x <= clear; x++) if (x * x + y * y <= clear * clear) { const j = i + y * G + x; if (j >= 0 && j < mask.length) { mask[j] = 0; focus[j] = 2; } }
    for (const eye of face.eyes) for (let i = 0; i < mask.length; i++) if (mask[i] && focus[i] && inside(eye, ((i % G) + 0.5) / G, (((i / G) | 0) + 0.5) / G)) mask[i] = 0;
    for (const i of brow) mask[i] = mask[i + 1] = 1;
    for (const i of pen) mask[i] = mask[i + 1] = mask[i + G] = mask[i + G + 1] = 1;
  }
  for (let i = 0; i < G; i++) for (const k of [0, 1, G - 2, G - 1]) mask[k * G + i] = mask[i * G + k] = 0;
  return { mask, focus };
}
