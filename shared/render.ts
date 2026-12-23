import { deflateSync } from 'node:zlib';
import { curve, decode, joinMask, SAMPLES, SIZE } from './portrait.js';

// The server has about 10 ms of processor time per request, so the preview is as small and simple as it can be while still looking sharp.
export const WIDTH = 600, HEIGHT = 315;
const N = 600, POINTS = 4096, RADIUS = 0.5;

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = (b: Uint8Array) => { let c = ~0; for (let i = 0; i < b.length; i++) c = crcTable[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };

/** Draws a saved portrait as a greyscale PNG for link previews, from the equation alone. */
export function renderPng(equation: Uint8Array): Uint8Array {
  const p = decode(equation, N), { x, y } = curve(p, N, POINTS), hide = joinMask(p), skip = SAMPLES / POINTS;
  const row = WIDTH + 1, raw = new Uint8Array(row * HEIGHT).fill(255);         // each row starts with its filter type, 0
  for (let v = 0; v < HEIGHT; v++) raw[v * row] = 0;
  const s = (HEIGHT - 16) / SIZE, ox = (WIDTH - SIZE * s) / 2, oy = 8, m = POINTS - 1;
  for (let i = 0; i < POINTS; i++) {
    if (hide[i * skip]) continue;
    const j = (i + 1) & m, ax = x[i] * s + ox, ay = y[i] * s + oy, dx = x[j] * s + ox - ax, dy = y[j] * s + oy - ay, l = dx * dx + dy * dy || 1e-9;
    const u0 = Math.max(0, Math.floor(Math.min(ax, ax + dx) - 1.5)), u1 = Math.min(WIDTH - 1, Math.floor(Math.max(ax, ax + dx) + 1.5)), v1 = Math.min(HEIGHT - 1, Math.floor(Math.max(ay, ay + dy) + 1.5));
    for (let v = Math.max(0, Math.floor(Math.min(ay, ay + dy) - 1.5)); v <= v1; v++) for (let u = u0; u <= u1; u++) {
      const a = u + 0.5 - ax, b = v + 0.5 - ay, q = (a * dx + b * dy) / l, t = q < 0 ? 0 : q > 1 ? 1 : q, e = a - t * dx, f = b - t * dy, ink = RADIUS + 0.5 - Math.sqrt(e * e + f * f);
      if (ink <= 0) continue;
      const g = 255 - 238 * (ink > 1 ? 1 : ink), o = v * row + u + 1;
      if (g < raw[o]) raw[o] = g;
    }
  }
  const chunk = (type: string, data: Uint8Array) => {
    const b = Buffer.alloc(data.length + 12);
    b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); b.set(data, 8); b.writeUInt32BE(crc(b.subarray(4, data.length + 8)), data.length + 8);
    return b;
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(WIDTH, 0); head.writeUInt32BE(HEIGHT, 4); head[8] = 8;
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 1 })), chunk('IEND', new Uint8Array())]));
}
