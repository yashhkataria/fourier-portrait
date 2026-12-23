import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { handle, type Platform } from './handlers.js';

/** Keeps portraits as files in a folder. */
export const folder = (dir: string): Pick<Platform, 'put' | 'get' | 'del'> => ({
  async put(id, value) { await mkdir(dir, { recursive: true }); await writeFile(`${dir}/${id}.json`, JSON.stringify(value)); },
  async get(id) { try { return JSON.parse(await readFile(`${dir}/${id}.json`, 'utf8')); } catch { return null; } },
  async del(id) { await rm(`${dir}/${id}.json`, { force: true }); },
});

/** Answers the same addresses as the Cloudflare Worker inside `vite dev` and `vite preview`. */
export function localApi(): Plugin {
  const answer = async (req: IncomingMessage, res: ServerResponse, next: (e?: unknown) => void) => {
    const url = new URL(req.url ?? '/', `http://${req.headers.host}`);
    if (!/^\/(api|p)\//.test(url.pathname)) return next();
    try {
      const body: Buffer[] = [];
      for await (const c of req) body.push(c as Buffer);
      const headers = new Headers(Object.entries(req.headers).filter(([k]) => !k.startsWith(':')).map(([k, v]) => [k, String(v)]));
      const r = await handle(new Request(url, { method: req.method, headers, body: body.length ? Buffer.concat(body) : undefined }), {
        ...folder('.data'), allow: async () => true, viewPage: async () => (await fetch(new URL('/view.html', url))).text(),
      });
      if (!r) return next();
      res.statusCode = r.status;
      r.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(Buffer.from(await r.arrayBuffer()));
    } catch (e) { next(e); }
  };
  return { name: 'local-api', configureServer: s => { s.middlewares.use(answer); }, configurePreviewServer: s => { s.middlewares.use(answer); } };
}
