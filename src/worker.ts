import * as ort from 'onnxruntime-web/wasm';
import { analyse, encode, SIZE } from '../shared/portrait.js';
import { strokes, GRID } from './lib/lines.js';
import { buildRoute, thin } from './lib/route.js';
import type { Face, Person } from './lib/face.js';

export type Ask = { type: 'load' } | { type: 'make'; rgba: Uint8ClampedArray; size: number; face: Face | null; person: Person | null };
export type Tell =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready' }
  | { type: 'step'; step: 'route' | 'equation' }
  | { type: 'done'; portrait: Uint8Array; strokes: number; length: number; ms: Record<string, number> }
  | { type: 'error'; message: string };

const tell = (m: Tell) => postMessage(m);

let session: Promise<ort.InferenceSession> | undefined;
const load = () => session ??= (async () => {
  const at = (f: string) => new URL(`/vendor/ort-wasm-simd-threaded.${f}`, location.origin).href;
  ort.env.wasm.wasmPaths = { mjs: at('mjs'), wasm: at('wasm') };
  ort.env.wasm.initTimeout = 90_000;
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
  const r = await fetch('/models/line-art.onnx');
  if (!r.ok || !r.body) throw new Error('The drawing model could not be downloaded');
  const total = +(r.headers.get('content-length') ?? 0) || 5080767, parts: Uint8Array[] = [], reader = r.body.getReader();
  let loaded = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); loaded += value.length; tell({ type: 'progress', loaded: Math.min(loaded, total), total }); }
  const bytes = new Uint8Array(loaded);
  let o = 0;
  for (const p of parts) { bytes.set(p, o); o += p.length; }
  return ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
})().catch(e => { session = undefined; throw e; });

async function make({ rgba, size, face, person }: Extract<Ask, { type: 'make' }>) {
  const ms: Record<string, number> = {}; let t = performance.now();
  const lap = (k: string) => { const n = performance.now(); ms[k] = Math.round(n - t); t = n; };
  const s = await load(); lap('load'); tell({ type: 'ready' });
  const q = size * size, input = new Float32Array(3 * q);
  for (let i = 0; i < q; i++) for (let c = 0; c < 3; c++) input[c * q + i] = rgba[i * 4 + c] / 255;
  const gray = (await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, size, size]) }))[s.outputNames[0]].data as Float32Array;
  lap('lines');
  tell({ type: 'step', step: 'route' });
  const { mask, focus } = strokes(gray, size, face, person);
  thin(mask, GRID); lap('thin');
  const r = buildRoute(mask, GRID, (x, y) => (focus[y * GRID + x] ? 12 : 28), (x, y) => (focus[y * GRID + x] ? 7 : 24), (x, y) => [1, 1.25, 3][focus[y * GRID + x]]); lap('route');
  if (r.strokes < 4 || r.length < 3 * SIZE) throw new Error('No clear lines found');
  tell({ type: 'step', step: 'equation' });
  const portrait = encode(analyse(r.x, r.y, r.joins)); lap('equation');
  tell({ type: 'done', portrait, strokes: r.strokes, length: r.length, ms });
}

onmessage = (e: MessageEvent<Ask>) => {
  (e.data.type === 'load' ? load() : make(e.data)).catch((x: unknown) => tell({ type: 'error', message: x instanceof Error ? x.message : String(x) }));
};
