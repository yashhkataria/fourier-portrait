import { handle } from './handlers.js';

interface Statement { bind(...v: unknown[]): Statement; run(): Promise<unknown>; first<T>(): Promise<T | null> }
/** The Cloudflare services listed in wrangler.jsonc. */
interface Env {
  DB: { prepare(sql: string): Statement };
  SHARES: { limit(o: { key: string }): Promise<{ success: boolean }> };
  ASSETS: { fetch(url: URL | Request): Promise<Response> };
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const answer = await handle(req, {
      async put(id, v) { await env.DB.prepare('INSERT INTO portraits (id, created, delete_hash, equation) VALUES (?, ?, ?, ?)').bind(id, v.created, v.deleteHash, v.equation).run(); },
      get: id => env.DB.prepare('SELECT created, delete_hash AS deleteHash, equation FROM portraits WHERE id = ?').bind(id).first(),
      async del(id) { await env.DB.prepare('DELETE FROM portraits WHERE id = ?').bind(id).run(); },
      allow: async address => (await env.SHARES.limit({ key: address })).success,
      viewPage: async () => (await env.ASSETS.fetch(new URL('/view', req.url))).text(),
    });
    return answer ?? env.ASSETS.fetch(req);
  },
};
