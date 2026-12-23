import { dangerouslyDeleteByTag } from '@vercel/functions';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { decode, MAX_BYTES } from '../shared/portrait.js';
import { renderPng } from '../shared/render.js';
import { store } from './store.js';

const ID = /^[a-z2-7]{12}$/;
const PER_HOUR = 12;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const fail = (status: number, error: string) => json({ error }, status);
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const idOf = (req: Request) => { const id = new URL(req.url).searchParams.get('id') ?? ''; return ID.test(id) ? id : null; };
const newId = () => [...randomBytes(12)].map(b => 'abcdefghijklmnopqrstuvwxyz234567'[b & 31]).join('');

/** Kept at the CDN for a day so a popular portrait costs almost nothing, and purged by tag when it is deleted. */
const cached = (id: string, type: string) => ({
  'Content-Type': type, 'Cache-Control': 'public, max-age=0, must-revalidate', 'Vercel-CDN-Cache-Control': 'max-age=86400',
  'Vercel-Cache-Tag': `portrait-${id}`, 'X-Content-Type-Options': 'nosniff',
});

// A first line of defence that lives in memory, so it is per server instance. The README shows the firewall rule that backs it up.
const recent = new Map<string, number[]>();
function tooMany(ip: string): boolean {
  const now = Date.now(), list = (recent.get(ip) ?? []).filter(t => now - t < 3_600_000);
  if (recent.size > 5000) recent.clear();
  recent.set(ip, list);
  if (list.length >= PER_HOUR) return true;
  list.push(now);
  return false;
}

export async function create(req: Request): Promise<Response> {
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return fail(403, 'Portraits can only be shared from this site.');
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BYTES) return fail(413, 'That portrait is too large.');
  const bytes = new Uint8Array(await req.arrayBuffer());
  try { if (bytes.length > MAX_BYTES) throw 0; decode(bytes); } catch { return fail(400, 'That is not a portrait.'); }
  if (tooMany(req.headers.get('x-real-ip') ?? 'local')) return fail(429, `You can share ${PER_HOUR} portraits an hour. Please try again later.`);
  const id = newId(), key = randomBytes(18).toString('base64url');
  try { await store.put(id, { v: 1, created: new Date().toISOString(), deleteHash: hash(key), portrait: Buffer.from(bytes).toString('base64') }); }
  catch (e) { console.error('Could not save a portrait', e); return fail(503, 'Sharing is unavailable right now. Your portrait is still here, so please try again later.'); }
  return json({ id, key }, 201);
}

export async function read(req: Request): Promise<Response> {
  const id = idOf(req), saved = id && await store.get(id);
  if (!saved) return fail(404, 'This portrait was deleted, or the link is wrong.');
  return new Response(Buffer.from(saved.portrait, 'base64'), { headers: cached(id, 'application/octet-stream') });
}

export async function remove(req: Request): Promise<Response> {
  const id = idOf(req), saved = id && await store.get(id);
  if (!saved) return fail(404, 'This portrait is already gone.');
  const given = Buffer.from(hash((req.headers.get('authorization') ?? '').replace(/^Bearer /, ''))), want = Buffer.from(saved.deleteHash);
  if (given.length !== want.length || !timingSafeEqual(given, want)) return fail(403, 'Only the person who shared this portrait can delete it.');
  await store.del(id);
  let purged = true;
  if (process.env.VERCEL) try { await dangerouslyDeleteByTag(`portrait-${id}`); } catch (e) { console.error('Could not purge a deleted portrait', e); purged = false; }
  return json({ deleted: true, purged });
}

export async function preview(req: Request): Promise<Response> {
  const id = idOf(req), saved = id && await store.get(id);
  if (!saved) return fail(404, 'No such portrait.');
  return new Response(Buffer.from(renderPng(decode(Buffer.from(saved.portrait, 'base64')))), { headers: { ...cached(id, 'image/png'), 'Cross-Origin-Resource-Policy': 'cross-origin' } });
}

/** The shared page: the static view.html with this portrait's link preview filled in. */
export async function page(req: Request): Promise<Response> {
  const url = new URL(req.url), id = idOf(req), saved = id && await store.get(id);
  const r = await fetch(new URL('/view.html', url));
  if (!r.ok) return Response.redirect(new URL(`/view.html?id=${id ?? ''}`, url), 302);
  const html = await r.text();
  if (!saved) return new Response(html, { status: 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  const tags = `<meta property="og:url" content="${url.origin}/p/${id}">
<meta property="og:image" content="${url.origin}/api/preview?id=${id}">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">`;
  return new Response(html.replace('<!--preview-->', tags), { headers: cached(id, 'text/html; charset=utf-8') });
}
