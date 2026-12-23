import { decode, MAX_BYTES } from '../shared/portrait.js';
import { HEIGHT, renderPng, WIDTH } from '../shared/render.js';

/** What is kept for each shared portrait. The photo is never part of it. */
export interface Saved { created: string; /** SHA-256 of the creator's delete key. */ deleteHash: string; /** Equation, base64. */ equation: string }

/** What the app needs from wherever it runs: Cloudflare in production, a local folder while developing. */
export interface Platform {
  put(id: string, value: Saved): Promise<void>;
  get(id: string): Promise<Saved | null>;
  del(id: string): Promise<void>;
  /** False when this address has shared too many portraits in the last minute. */
  allow(address: string): Promise<boolean>;
  /** The HTML of the shared page. */
  viewPage(): Promise<string>;
}

const ID = /^[a-z2-7]{12}$/;
// Nothing is cached, so a deleted portrait is gone at once.
const headers = (type: string, more: Record<string, string> = {}) => ({ 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...more });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: headers('application/json') });
const fail = (status: number, error: string) => json({ error }, status);
const hash = async (s: string) => Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).toString('hex');
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

async function create(req: Request, on: Platform): Promise<Response> {
  const site = req.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return fail(403, 'Portraits can only be shared from this site.');
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BYTES) return fail(413, 'That portrait is too large.');
  if (!await on.allow(req.headers.get('cf-connecting-ip') ?? 'local')) return fail(429, 'That’s a lot of portraits at once. Please wait a minute and try again.');
  const bytes = new Uint8Array(await req.arrayBuffer());
  try { if (bytes.length > MAX_BYTES) throw 0; decode(bytes); } catch { return fail(400, 'That is not a portrait.'); }
  const id = [...random(12)].map(b => 'abcdefghijklmnopqrstuvwxyz234567'[b & 31]).join(''), key = Buffer.from(random(18)).toString('base64url');
  try { await on.put(id, { created: new Date().toISOString(), deleteHash: await hash(key), equation: Buffer.from(bytes).toString('base64') }); }
  catch (e) { console.error('Could not save a portrait', e); return fail(503, 'Sharing is unavailable right now. Your portrait is still here, so please try again later.'); }
  return json({ id, key }, 201);
}

async function remove(req: Request, on: Platform, id: string, saved: Saved): Promise<Response> {
  if (await hash((req.headers.get('authorization') ?? '').replace(/^Bearer /, '')) !== saved.deleteHash) return fail(403, 'Only the person who shared this portrait can delete it.');
  await on.del(id);
  return json({ deleted: true });
}

/** The static view.html with this portrait's link preview filled in. */
async function page(url: URL, on: Platform, id: string, saved: Saved | null): Promise<Response> {
  const html = await on.viewPage();
  if (!saved) return new Response(html, { status: 404, headers: headers('text/html; charset=utf-8') });
  const tags = `<meta property="og:url" content="${url.origin}/p/${id}">
<meta property="og:image" content="${url.origin}/api/preview?id=${id}">
<meta property="og:image:width" content="${WIDTH}"><meta property="og:image:height" content="${HEIGHT}">
<meta name="twitter:card" content="summary_large_image">`;
  return new Response(html.replace('<!--preview-->', tags), { headers: headers('text/html; charset=utf-8') });
}

/** Answers /p/<id> and /api/*. Returns null for anything else. */
export async function handle(req: Request, on: Platform): Promise<Response | null> {
  const url = new URL(req.url), shared = /^\/p\/([^/]+)\/?$/.exec(url.pathname), route = shared ? 'GET /p' : `${req.method === 'HEAD' ? 'GET' : req.method} ${url.pathname}`;
  if (route === 'POST /api/portraits') return create(req, on);
  if (!['GET /p', 'GET /api/portraits', 'DELETE /api/portraits', 'GET /api/preview'].includes(route)) return url.pathname.startsWith('/api/') ? fail(404, 'There is nothing here.') : null;
  const id = shared?.[1] ?? url.searchParams.get('id') ?? '', saved = ID.test(id) ? await on.get(id) : null;
  if (route === 'GET /p') return page(url, on, id, saved);
  if (!saved) return fail(404, 'This portrait was deleted, or the link is wrong.');
  if (route === 'DELETE /api/portraits') return remove(req, on, id, saved);
  const bytes = Buffer.from(saved.equation, 'base64');
  if (route === 'GET /api/portraits') return new Response(bytes, { headers: headers('application/octet-stream') });
  return new Response(renderPng(bytes) as BodyInit, { headers: headers('image/png', { 'Cross-Origin-Resource-Policy': 'cross-origin' }) });
}
