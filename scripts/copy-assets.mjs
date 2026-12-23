// Copies the WebAssembly runtimes out of node_modules so the site serves everything itself.
// They stay outside the bundle on purpose: ONNX Runtime starts its threads from its own .mjs file.
import { cpSync, mkdirSync } from 'node:fs';
const from = { 'node_modules/@mediapipe/tasks-vision/wasm': ['vision_wasm_internal.js', 'vision_wasm_internal.wasm'], 'node_modules/onnxruntime-web/dist': ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm'] };
mkdirSync('public/vendor', { recursive: true });
for (const [dir, files] of Object.entries(from)) for (const f of files) cpSync(`${dir}/${f}`, `public/vendor/${f}`);
