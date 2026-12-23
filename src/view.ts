import './style.css';
import { decode } from '../shared/portrait.js';
import type { Player } from './lib/player.js';
import { deleteButton, keyFor } from './lib/shares.js';
import { setUpTheme } from './lib/theme.js';
import { mountViewer } from './lib/viewer.js';

const $ = (id: string) => document.getElementById(id)!;
let player: Player | undefined;
setUpTheme(() => player?.recolour());
const id = /^\/p\/([a-z2-7]{12})$/.exec(location.pathname)?.[1] ?? new URLSearchParams(location.search).get('id') ?? '';
const gone = (title: string, message: string) => { document.querySelector('.split')?.classList.remove('split'); player?.destroy(); player = undefined; $('portrait').innerHTML = ''; $('owner').textContent = ''; $('title').textContent = title; $('intro').textContent = message; };

try {
  const r = await fetch(`/api/portraits?id=${encodeURIComponent(id)}`);
  if (r.status === 404) gone('This portrait isn’t here', 'It was deleted, or the link is incomplete.');
  else if (!r.ok) throw new Error(String(r.status));
  else {
    player = mountViewer($('portrait'), decode(new Uint8Array(await r.arrayBuffer())));
    if (keyFor(id)) deleteButton($('owner'), id, m => gone('Portrait deleted', m));
  }
} catch (e) { console.error(e); gone('This portrait didn’t load', 'Check your connection and reload the page.'); }
