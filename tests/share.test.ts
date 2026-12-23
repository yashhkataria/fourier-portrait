import { mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { folder } from '../server/dev.js';
import { handle } from '../server/handlers.js';

const dir = mkdtempSync(join(tmpdir(), 'portraits-')), site = 'https://example.test', body = readFileSync('public/example.bin');
let left = 100;
const on = { ...folder(dir), allow: async () => left-- > 0, viewPage: async () => '<head><!--preview--></head>' };
const call = async (path: string, init?: RequestInit) => (await handle(new Request(site + path, init), on))!;
const post = (b: BodyInit, headers: Record<string, string> = {}) => call('/api/portraits', { method: 'POST', body: b, headers });

it('saves, serves and deletes a portrait', async () => {
  const r = await post(body), { id, key } = await r.json();
  expect(r.status).toBe(201);
  expect(new Uint8Array(await (await call(`/api/portraits?id=${id}`)).arrayBuffer())).toEqual(new Uint8Array(body));
  expect(readFileSync(join(dir, `${id}.json`), 'utf8')).not.toContain(key);

  const png = new Uint8Array(await (await call(`/api/preview?id=${id}`)).arrayBuffer());
  expect([...png.slice(1, 4)].map(c => String.fromCharCode(c)).join('')).toBe('PNG');

  const del = (k: string) => call(`/api/portraits?id=${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${k}` } });
  expect((await del('wrong')).status).toBe(403);
  expect((await call(`/api/portraits?id=${id}`)).status).toBe(200);
  expect((await del(key)).status).toBe(200);
  expect((await call(`/api/portraits?id=${id}`)).status).toBe(404);
  expect(readdirSync(dir)).toHaveLength(0);
});

it('fills in the link preview', async () => {
  const { id } = await (await post(body)).json();
  const html = await (await call(`/p/${id}`)).text();
  expect(html).toContain(`<meta property="og:image" content="${site}/api/preview?id=${id}">`);
  expect((await call('/p/aaaaaaaaaaaa')).status).toBe(404);
});

it('refuses other sites, junk, odd ids and floods', async () => {
  expect((await post(body, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
  expect((await post('hello')).status).toBe(400);
  expect((await post(new Uint8Array(200_000))).status).toBe(400);
  expect((await call('/api/portraits?id=../../etc/passwd')).status).toBe(404);
  left = 0;
  expect((await post(body)).status).toBe(429);
  expect(await handle(new Request(`${site}/other`), on)).toBeNull();
});
