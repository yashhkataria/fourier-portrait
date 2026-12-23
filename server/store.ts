import { del, get, put } from '@vercel/blob';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';

/** One small JSON file per shared portrait. The photo is never part of it. */
export interface Saved { v: 1; created: string; /** SHA-256 of the creator's delete key. */ deleteHash: string; /** Equation, base64. */ portrait: string }

export interface Store {
  put(id: string, value: Saved): Promise<void>;
  get(id: string): Promise<Saved | null>;
  del(id: string): Promise<void>;
}

const path = (id: string) => `portraits/${id}.json`;

const blob: Store = {
  async put(id, value) { await put(path(id), JSON.stringify(value), { access: 'private', contentType: 'application/json', cacheControlMaxAge: 60 }); },
  // The site's own CDN does the caching, so always read the original here: a deleted portrait must stay deleted.
  async get(id) { const r = await get(path(id), { access: 'private', useCache: false }); return r?.stream ? await new Response(r.stream).json() as Saved : null; },
  async del(id) { await del(path(id)); },
};

/** Used by `npm run dev` and the tests. */
export const folder = (dir: string): Store => ({
  async put(id, value) { await mkdir(dir, { recursive: true }); await writeFile(`${dir}/${id}.json`, JSON.stringify(value)); },
  async get(id) { try { return JSON.parse(await readFile(`${dir}/${id}.json`, 'utf8')); } catch { return null; } },
  async del(id) { await rm(`${dir}/${id}.json`, { force: true }); },
});

export const store: Store = process.env.VERCEL ? blob : folder(process.env.PORTRAIT_DIR ?? '.data');
