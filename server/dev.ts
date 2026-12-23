import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { create, page, preview, read, remove } from './handlers.js';

const routes: Record<string, (r: Request) => Promise<Response>> = {
  'POST /api/portraits': create, 'GET /api/portraits': read, 'DELETE /api/portraits': remove, 'GET /api/preview': preview, 'GET /api/page': page,
};

/** Runs the Vercel functions inside `vite dev` and `vite preview`, with portraits kept in a local folder. */
export function localApi(): Plugin {
  const handle = async (req: IncomingMessage, res: ServerResponse, next: (e?: unknown) => void) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host}`), shared = /^\/p\/([^/]+)$/.exec(url.pathname);
    if (shared) { url.pathname = '/api/page'; url.searchParams.set('id', shared[1]); }
    const run = routes[`${req.method} ${url.pathname}`];
    if (!run) return next();
    try {
      const body: Buffer[] = [];
      for await (const c of req) body.push(c as Buffer);
      const headers = new Headers(Object.entries(req.headers).filter(([k]) => !k.startsWith(':')).map(([k, v]) => [k, String(v)]));
      const r = await run(new Request(url, { method: req.method, headers, body: body.length ? Buffer.concat(body) : undefined }));
      res.statusCode = r.status;
      r.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(Buffer.from(await r.arrayBuffer()));
    } catch (e) { next(e); }
  };
  return { name: 'local-api', configureServer: s => { s.middlewares.use(handle); }, configurePreviewServer: s => { s.middlewares.use(handle); } };
}
