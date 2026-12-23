import { SAMPLES, SIZE } from '../../shared/portrait.js';

/** Zhang-Suen thinning: reduces strokes to one-pixel lines, in place. Border pixels must be empty. */
export function thin(m: Uint8Array, w: number): void {
  const D = [-w, -w + 1, 1, w + 1, w, w - 1, -1, -w - 1];
  let on: number[] = [];
  for (let i = 0; i < m.length; i++) if (m[i]) on.push(i);
  for (let changed = true; changed;) {
    changed = false;
    for (let step = 0; step < 2; step++) {
      const drop: number[] = [];
      for (const i of on) {
        let b = 0, a = 0;
        for (let k = 0; k < 8; k++) { const p = m[i + D[k]]; b += p; if (!p && m[i + D[(k + 1) & 7]]) a++; }
        if (b < 2 || b > 6 || a !== 1) continue;
        const N = m[i - w], E = m[i + 1], S = m[i + w], W = m[i - 1];
        if (step ? (N && E && W) || (N && S && W) : (N && E && S) || (E && S && W)) continue;
        drop.push(i);
      }
      for (const i of drop) m[i] = 0;
      if (drop.length) { changed = true; on = on.filter(i => m[i]); }
    }
  }
}

export interface Route { x: Float64Array; y: Float64Array; joins: [number, number][]; strokes: number; length: number }

/**
 * Turns one-pixel lines into a single closed pen route that covers every line.
 * Separate strokes are linked by the shortest joins, then just enough lines are retraced
 * for an Euler circuit to exist.
 * `minLength(x, y)` is the shortest stroke worth keeping around that pixel, and a join longer than
 * `maxGap(x, y)` is marked so the pen can lift over it. Where `pace(x, y)` is higher the pen moves
 * slower, which gives that part of the picture a bigger share of the equation's precision.
 */
export function buildRoute(m: Uint8Array, w: number, minLength: (x: number, y: number) => number, maxGap: (x: number, y: number) => number, pace: (x: number, y: number) => number = () => 1, spur = 7): Route {
  const h = m.length / w;
  const link = (i: number): number[] => {           // neighbours, skipping diagonals that a corner already covers
    const r: number[] = [];
    for (const d of [-w, 1, w, -1]) if (m[i + d]) r.push(i + d);
    for (const [dy, dx] of [[-w, 1], [w, 1], [w, -1], [-w, -1]]) if (m[i + dy + dx] && !m[i + dy] && !m[i + dx]) r.push(i + dy + dx);
    return r;
  };

  // Trim hairs: short dead ends hanging off a junction.
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || link(i).length !== 1) continue;
    const path = [i];
    let prev = -1, cur = i;
    while (path.length <= spur) {
      const next = link(cur).filter(j => j !== prev);
      if (next.length !== 1) { if (next.length > 1) { path.pop(); for (const j of path) m[j] = 0; } break; }
      prev = cur; cur = next[0]; path.push(cur);
    }
  }

  // Drop specks.
  const seen = new Uint8Array(m.length);
  let strokes = 0;
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || seen[i]) continue;
    const part = [i]; seen[i] = 1;
    let need = Infinity;
    for (let q = 0; q < part.length; q++) {
      need = Math.min(need, minLength(part[q] % w, (part[q] / w) | 0));
      for (const j of link(part[q])) if (!seen[j]) { seen[j] = 1; part.push(j); }
    }
    if (part.length < need) for (const j of part) m[j] = 0; else strokes++;
  }

  // Pixel graph.
  const id = new Int32Array(m.length).fill(-1), px: number[] = [];
  for (let i = 0; i < m.length; i++) if (m[i]) { id[i] = px.length; px.push(i); }
  const n = px.length;
  if (n < 50) throw new Error('No clear lines found');
  const eu: number[] = [], ev: number[] = [], parent = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i: number) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const tree: [number, number][][] = Array.from({ length: n }, () => []);
  const connect = (a: number, b: number): boolean => {
    const p = find(a), q = find(b);
    if (p === q) return false;
    parent[p] = q; tree[a].push([b, eu.length]); tree[b].push([a, eu.length]);
    return true;
  };
  for (let a = 0; a < n; a++) for (const j of link(px[a])) if (id[j] > a) { connect(a, id[j]); eu.push(a); ev.push(id[j]); }
  const real = eu.length;

  // Shortest joins: grow every stroke outwards, and where two territories meet there is a candidate.
  const near = id.slice(), dist = (i: number, a: number) => ((i % w) - (px[a] % w)) ** 2 + (((i / w) | 0) - ((px[a] / w) | 0)) ** 2;
  const relax = (i: number, ds: number[]) => {
    for (const d of ds) { const a = near[i + d]; if (a >= 0 && (near[i] < 0 || dist(i, a) < dist(i, near[i]))) near[i] = a; }
  };
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 1; y < h - 1; y++) { for (let x = 1; x < w - 1; x++) relax(y * w + x, [-1, -w, -w - 1, -w + 1]); for (let x = w - 2; x > 0; x--) relax(y * w + x, [1]); }
    for (let y = h - 2; y > 0; y--) { for (let x = w - 2; x > 0; x--) relax(y * w + x, [1, w, w + 1, w - 1]); for (let x = 1; x < w - 1; x++) relax(y * w + x, [-1]); }
  }
  const cand: [number, number, number][] = [];
  for (let y = 1; y < h - 2; y++) for (let x = 1; x < w - 2; x++) {
    const i = y * w + x, a = near[i];
    for (const d of [1, w]) { const b = near[i + d]; if (a >= 0 && b >= 0 && a !== b && find(a) !== find(b)) cand.push([dist(px[a], b), a, b]); }
  }
  cand.sort((p, q) => p[0] - q[0]);
  for (const [, a, b] of cand) if (connect(a, b)) { eu.push(a); ev.push(b); }

  // Retrace tree edges until every point has an even number of lines.
  const edges: number[] = [], adj: [number, number][][] = Array.from({ length: n }, () => []), deg = new Int32Array(n);
  const add = (e: number) => { const k = edges.push(e) - 1; adj[eu[e]].push([ev[e], k]); adj[ev[e]].push([eu[e], k]); deg[eu[e]]++; deg[ev[e]]++; };
  for (let e = 0; e < eu.length; e++) add(e);
  const order = [0], up = new Int32Array(n).fill(-1), upEdge = new Int32Array(n), vis = new Uint8Array(n);
  vis[0] = 1;
  for (let q = 0; q < order.length; q++) for (const [b, e] of tree[order[q]]) if (!vis[b]) { vis[b] = 1; up[b] = order[q]; upEdge[b] = e; order.push(b); }
  for (let q = order.length - 1; q > 0; q--) if (deg[order[q]] & 1) add(upEdge[order[q]]);

  // Euler circuit (Hierholzer).
  const used = new Uint8Array(edges.length), stack: [number, number][] = [[0, -1]], tour: [number, number][] = [];
  while (stack.length) {
    const a = adj[stack[stack.length - 1][0]];
    while (a.length && used[a[a.length - 1][1]]) a.pop();
    if (a.length) { const [b, k] = a.pop()!; used[k] = 1; stack.push([b, edges[k]]); } else tour.push(stack.pop()!);
  }
  const xs: number[] = [], ys: number[] = [], hop: number[] = [];
  for (let q = 0; q + 1 < tour.length; q++) {
    const [a, e] = tour[q], b = tour[q + 1][0], ax = px[a] % w, ay = (px[a] / w) | 0, bx = px[b] % w, by = (px[b] / w) | 0;
    const s = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay)));
    for (let t = 0; t < s; t++) { xs.push(ax + ((bx - ax) * t) / s); ys.push(ay + ((by - ay) * t) / s); hop.push(e >= real && s > maxGap(ax, ay) ? 1 : 0); }
  }

  // Smooth the pixel stairs, then walk the route at the chosen pace.
  const L = xs.length, R = 6, g = Array.from({ length: 2 * R + 1 }, (_, i) => Math.exp(-((i - R) ** 2) / 8)), gs = g.reduce((a, b) => a + b);
  const sx = new Float64Array(L + 1), sy = new Float64Array(L + 1), at = new Float64Array(L + 1);
  for (let i = 0; i < L; i++) for (let k = 0; k <= 2 * R; k++) { const j = (i + k - R + L * R) % L; sx[i] += (xs[j] * g[k]) / gs; sy[i] += (ys[j] * g[k]) / gs; }
  sx[L] = sx[0]; sy[L] = sy[0];
  let length = 0;
  for (let i = 0; i < L; i++) { const d = Math.hypot(sx[i + 1] - sx[i], sy[i + 1] - sy[i]); length += d; at[i + 1] = at[i] + d * pace(Math.round(sx[i]), Math.round(sy[i])); }
  const x = new Float64Array(SAMPLES), y = new Float64Array(SAMPLES), joins: [number, number][] = [], u = SIZE / w;
  let open = false;
  for (let i = 0, j = 0; i < SAMPLES; i++) {
    const t = (i * at[L]) / SAMPLES;
    while (j < L - 1 && at[j + 1] <= t) j++;
    const f = (t - at[j]) / (at[j + 1] - at[j] || 1);
    x[i] = (sx[j] + (sx[j + 1] - sx[j]) * f + 0.5) * u; y[i] = (sy[j] + (sy[j + 1] - sy[j]) * f + 0.5) * u;
    if (hop[j]) { if (open) joins[joins.length - 1][1]++; else joins.push([i, 1]); open = true; } else open = false;
  }
  return { x, y, joins, strokes, length: length * u };
}
