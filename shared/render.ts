import { deflateSync } from 'node:zlib';
import { curve, joinMask, MAX_N, SAMPLES, SIZE, type Portrait } from './portrait.js';

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = (b: Uint8Array) => { let c = ~0; for (const v of b) c = crcTable[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0; };

/** Draws the portrait as a greyscale PNG for link previews, from the equation alone. */
export function renderPng(p: Portrait, w = 1200, h = 630): Uint8Array {
  const px = new Uint8Array(w * h).fill(255), { x, y } = curve(p, MAX_N), hide = joinMask(p);
  const s = (h - 30) / SIZE, ox = (w - SIZE * s) / 2, oy = 15, r = 0.85;
  for (let i = 0; i < SAMPLES; i++) {
    if (hide[i]) continue;
    const j = (i + 1) % SAMPLES, ax = x[i] * s + ox, ay = y[i] * s + oy, dx = x[j] * s + ox - ax, dy = y[j] * s + oy - ay, l = dx * dx + dy * dy || 1e-9;
    const x1 = Math.min(w - 1, Math.ceil(Math.max(ax, ax + dx) + r + 1)), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, ay + dy) + r + 1));
    for (let v = Math.max(0, Math.floor(Math.min(ay, ay + dy) - r - 1)); v <= y1; v++) for (let u = Math.max(0, Math.floor(Math.min(ax, ax + dx) - r - 1)); u <= x1; u++) {
      const t = Math.max(0, Math.min(1, ((u + 0.5 - ax) * dx + (v + 0.5 - ay) * dy) / l)), d = Math.hypot(u + 0.5 - ax - t * dx, v + 0.5 - ay - t * dy);
      const g = 255 - 238 * Math.max(0, Math.min(1, r + 0.5 - d));
      if (g < px[v * w + u]) px[v * w + u] = g;
    }
  }
  const raw = new Uint8Array((w + 1) * h);
  for (let v = 0; v < h; v++) raw.set(px.subarray(v * w, (v + 1) * w), v * (w + 1) + 1);
  const chunk = (type: string, data: Uint8Array) => {
    const b = Buffer.alloc(data.length + 12);
    b.writeUInt32BE(data.length, 0); b.write(type, 4, 'latin1'); b.set(data, 8); b.writeUInt32BE(crc(b.subarray(4, data.length + 8)), data.length + 8);
    return b;
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8;
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', new Uint8Array())]));
}
