import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, expect, it, vi } from 'vitest';

const dir = mkdtempSync(join(tmpdir(), 'portraits-')), site = 'https://example.test', body = readFileSync('public/example.bin');
let h: typeof import('../server/handlers.js');
beforeAll(async () => { process.env.PORTRAIT_DIR = dir; h = await import('../server/handlers.js'); });
const post = (b: BodyInit, headers: Record<string, string> = {}) => h.create(new Request(`${site}/api/portraits`, { method: 'POST', body: b, headers }));
const at = (path: string, id: string, init?: RequestInit) => new Request(`${site}${path}?id=${id}`, init);

it('saves, serves and deletes a portrait', async () => {
  const r = await post(body), { id, key } = await r.json();
  expect(r.status).toBe(201);
  expect(new Uint8Array(await (await h.read(at('/api/portraits', id))).arrayBuffer())).toEqual(new Uint8Array(body));
  expect(readFileSync(join(dir, `${id}.json`), 'utf8')).not.toContain(key);

  const png = new Uint8Array(await (await h.preview(at('/api/preview', id))).arrayBuffer());
  expect([...png.slice(1, 4)].map(c => String.fromCharCode(c)).join('')).toBe('PNG');

  const del = (k: string) => h.remove(at('/api/portraits', id, { method: 'DELETE', headers: { Authorization: `Bearer ${k}` } }));
  expect((await del('wrong')).status).toBe(403);
  expect((await h.read(at('/api/portraits', id))).status).toBe(200);
  expect((await del(key)).status).toBe(200);
  expect((await h.read(at('/api/portraits', id))).status).toBe(404);
  expect(readdirSync(dir)).toHaveLength(0);
});

it('fills in the link preview', async () => {
  const { id } = await (await post(body)).json();
  vi.stubGlobal('fetch', async () => new Response('<head><!--preview--></head>'));
  const html = await (await h.page(at('/api/page', id))).text();
  expect(html).toContain(`<meta property="og:image" content="${site}/api/preview?id=${id}">`);
  expect((await h.page(at('/api/page', 'aaaaaaaaaaaa'))).status).toBe(404);
  vi.unstubAllGlobals();
});

it('refuses other sites, junk, odd ids and floods', async () => {
  expect((await post(body, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
  expect((await post('hello')).status).toBe(400);
  expect((await post(new Uint8Array(200_000))).status).toBe(400);
  expect((await h.read(at('/api/portraits', '../../etc/passwd'))).status).toBe(404);
  const codes = [];
  for (let i = 0; i < 14; i++) codes.push((await post(body, { 'x-real-ip': '9.9.9.9' })).status);
  expect(codes.filter(c => c === 201)).toHaveLength(12); expect(codes.at(-1)).toBe(429);
});
