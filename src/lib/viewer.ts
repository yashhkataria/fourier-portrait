import { errors, MAX_N, type Portrait } from '../../shared/portrait.js';
import { Player } from './player.js';

const SUB = '₀₁₂₃₄₅₆₇₈₉', sub = (k: number) => (k < 0 ? '₋' : '') + [...String(Math.abs(k))].map(d => SUB[+d]).join('');
const num = (v: number) => Math.abs(v).toFixed(2), complex = (a: number, b: number) => `${a < 0 ? '−' : ''}${num(a)} ${b < 0 ? '−' : '+'} ${num(b)}i`, whole = (n: number) => n.toLocaleString('en');

/** The drawing with its controls and equation. `photo` is shown small in the corner, and only where the photo already is: on its owner's device. */
export function mountViewer(host: HTMLElement, p: Portrait, photo?: { src: string; alt: string }) {
  host.innerHTML = `
    <div class="stage drawing"><canvas role="img" aria-label="A portrait drawn by one equation"></canvas>${photo ? '<img class="corner" alt="">' : ''}</div>
    <div class="controls"><label for="n">N</label><input id="n" type="range" min="0" max="1000" step="any"><input id="n-exact" type="number" min="1" max="${MAX_N}" inputmode="numeric" aria-label="Exact value of N"></div>
    <p class="facts" id="facts"></p>
    <div class="actions plays"><button id="run" class="soft"></button><button id="trace" class="soft"></button></div>
    <div class="equation" aria-label="z of t equals the sum over k from minus N to N of c k times e to the 2 pi i k t"><span><i>z</i>(<i>t</i>) =</span> <span class="sum"><small id="top"></small><b>Σ</b><small id="bottom"></small></span> <span><i>c<sub>k</sub></i> <i>e</i><sup>2π<i>ikt</i></sup></span></div>
    <details><summary>See the numbers in this equation</summary>
      <p>Each <i>c<sub>k</sub></i> is one circle: its size, and where it starts turning. These are the largest of <span id="count"></span>.</p>
      <ul id="terms"></ul><button id="copy-eq" class="link">Copy the full equation</button>
    </details>`;
  const $ = <T extends HTMLElement>(id: string) => host.querySelector<T>('#' + id)!;
  if (photo) Object.assign(host.querySelector('img')!, photo);
  const player = new Player(host.querySelector('canvas')!, p), { share } = errors(p), slider = $<HTMLInputElement>('n'), exact = $<HTMLInputElement>('n-exact'), details = host.querySelector('details')!;
  const toSlider = (n: number) => (1000 * Math.log(n)) / Math.log(MAX_N), fromSlider = (v: number) => MAX_N ** (v / 1000);

  let typing = false;
  const show = () => {
    const n = player.n, e = share[n] * 100, { mode } = player;
    if (Math.round(fromSlider(+slider.value)) !== n) slider.value = String(toSlider(n));
    if (!typing) exact.value = String(n);
    slider.setAttribute('aria-valuetext', `${whole(n)} ${n === 1 ? 'harmonic' : 'harmonics'}`);
    $('facts').textContent = `${whole(n)} ${n === 1 ? 'harmonic' : 'harmonics'}, ${e < 0.01 ? 'under 0.01' : e.toFixed(e < 1 ? 2 : 1)}% error`;
    $('run').textContent = mode === 'run' ? 'Pause' : n > 1 && n < MAX_N ? `Run N up to ${whole(MAX_N)}` : `Run N from 1 to ${whole(MAX_N)}`;
    $('trace').textContent = mode === 'trace' ? 'Skip to the end' : 'Draw it with circles';
    $('top').textContent = String(n); $('bottom').innerHTML = `<i>k</i> = −${n}`;
    if (!details.open) return;
    $('count').textContent = whole(2 * n + 1);
    $('terms').innerHTML = player.order.filter(k => Math.abs(k) <= n).slice(0, 8).map(k => `<li><i>c</i>${sub(k)} = ${complex(p.re[k + MAX_N], p.im[k + MAX_N])}</li>`).join('');
  };
  player.onchange = show;
  details.ontoggle = show;
  $('run').onclick = () => (player.mode === 'run' ? player.stop() : player.run());
  $('trace').onclick = () => (player.mode === 'trace' ? player.stop() : player.trace());
  slider.oninput = () => player.setN(fromSlider(+slider.value));
  slider.onkeydown = e => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (d) { e.preventDefault(); player.setN(player.n + d * Math.max(1, Math.round(player.n / 40))); } };
  exact.oninput = () => { if (exact.value) { typing = true; player.setN(+exact.value); typing = false; } };
  exact.onchange = show;
  $('copy-eq').onclick = async () => {
    const n = player.n, terms = Array.from({ length: 2 * n + 1 }, (_, i) => i - n).map(k => `(${p.re[k + MAX_N].toFixed(4)}${p.im[k + MAX_N] < 0 ? '-' : '+'}${Math.abs(p.im[k + MAX_N]).toFixed(4)}i)*e^(2*pi*i*${k}*t)`);
    try { await navigator.clipboard.writeText('z(t) = ' + terms.join(' + ')); $('copy-eq').textContent = 'Copied'; } catch { $('copy-eq').textContent = 'Copying was blocked by the browser'; }
    setTimeout(() => { $('copy-eq').textContent = 'Copy the full equation'; }, 2000);
  };
  show();
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) player.run();
  return player;
}
