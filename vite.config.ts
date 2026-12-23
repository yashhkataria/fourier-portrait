import { defaultClientConditions, defineConfig } from 'vite';
import { localApi } from './server/dev.js';

// These two headers let the drawing model use several CPU cores. public/_headers sets them in production.
const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' };

export default defineConfig({
  plugins: [localApi()],
  worker: { format: 'es' },
  resolve: { conditions: ['onnxruntime-web-use-extern-wasm', ...defaultClientConditions] },
  server: { headers },
  preview: { headers },
  build: { target: 'es2022', rollupOptions: { input: ['index.html', 'view.html'] } },
});
