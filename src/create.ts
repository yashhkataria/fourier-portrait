import './style.css';
import { decode, MAX_N } from '../shared/portrait.js';
import { Cropper } from './lib/crop.js';
import type { Player } from './lib/player.js';
import { deleteButton, linkFor, share } from './lib/shares.js';
import { setUpTheme } from './lib/theme.js';
import { mountViewer } from './lib/viewer.js';
import type { Ask, Tell } from './worker.js';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const SIZE = 512, STEPS = ['lines', 'route', 'equation'] as const;
type View = 'start' | 'crop' | 'work' | 'done';

let photo = '', player: Player | undefined, worker: Worker | undefined, cropper: Cropper | undefined, job = 0;
setUpTheme(() => player?.recolour());

const views: View[] = ['start', 'crop', 'work', 'done'];
function go(v: View) {
  for (const x of views) $(x).hidden = x !== v;
  player?.destroy(); player = undefined;
  $('example').textContent = $('result').textContent = '';   // one viewer at a time, so its ids stay unique
}
const say = (message: string) => { $('error').textContent = message; $('error').hidden = !message; };
const send = (m: Ask) => { (worker ??= new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })).postMessage(m); };
const vision = () => import('./lib/face.js');

async function showExample() {
  try {
    const r = await fetch('/example.bin');
    if (!r.ok || $('start').hidden) return;
    player = mountViewer($('example'), decode(new Uint8Array(await r.arrayBuffer())), { src: '/example.jpg', alt: 'The NASA photo this drawing was made from' });
  } catch { /* the page works without its example */ }
}

async function open(file: File | undefined) {
  if (!file) return;
  say('');
  const mine = ++job;
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); }
  catch { say(/hei[cf]/i.test(file.type + file.name) ? 'This browser can’t open HEIC photos. Save it as a JPEG or PNG and try again.' : 'That file isn’t a picture this browser can open. Try a JPEG or PNG.'); return; }
  if (mine !== job) return;
  const k = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height)), img = document.createElement('canvas');
  img.width = Math.max(1, Math.round(bitmap.width * k)); img.height = Math.max(1, Math.round(bitmap.height * k));
  const g = img.getContext('2d')!;
  g.imageSmoothingQuality = 'high'; g.fillStyle = '#fff'; g.fillRect(0, 0, img.width, img.height); g.drawImage(bitmap, 0, 0, img.width, img.height); bitmap.close();
  go('crop');
  const c = cropper = new Cropper($('crop-canvas'), img, $('zoom'));
  $('crop-hint').textContent = 'Looking for a face…';
  send({ type: 'load' });                              // start the download while the person is cropping
  try {
    const face = await (await vision()).findFace(img);
    if (mine !== job) return;
    if (face) c.frame(face.box);
    $('crop-hint').textContent = face ? 'Drag to move. The face should fill about half the square.' : 'No face found. You can still go on, but portraits work best.';
  } catch { if (mine === job) $('crop-hint').textContent = 'Drag to move. The face should fill about half the square.'; }
}

function step(at: number, note = '') {
  STEPS.forEach((s, i) => { const li = $('step-' + s); li.className = i < at ? 'past' : i === at ? 'now' : ''; if (i === at) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current'); });
  $('note').textContent = note;
}

async function generate() {
  if (!cropper) return;
  const mine = ++job, c = cropper.render(SIZE);
  go('work'); step(0, 'Getting ready…');
  photo = cropper.render(320).toDataURL('image/jpeg', 0.9);
  $<HTMLImageElement>('work-photo').src = photo;
  try {
    let face = null, person = null;
    try { const v = await vision(); face = await v.findFace(c); person = face && await v.findPerson(c); } catch (e) { console.warn('Face detection is unavailable', e); }
    if (mine !== job) return;
    const done = await new Promise<Extract<Tell, { type: 'done' }>>((ok, no) => {
      send({ type: 'make', rgba: c.getContext('2d')!.getImageData(0, 0, SIZE, SIZE).data, size: SIZE, face, person });
      worker!.onerror = () => no(new Error('The drawing engine could not start in this browser.'));
      worker!.onmessage = ({ data: m }: MessageEvent<Tell>) => {
        if (mine !== job) return;
        if (m.type === 'progress') step(0, m.loaded < m.total ? `Downloading the drawing model, ${(m.loaded / 1e6).toFixed(1)} of ${(m.total / 1e6).toFixed(1)} MB` : 'This takes a few seconds.');
        else if (m.type === 'ready') step(0, 'This takes a few seconds.');
        else if (m.type === 'step') step(STEPS.indexOf(m.step));
        else if (m.type === 'done') ok(m);
        else no(new Error(m.message));
      };
    });
    if (mine !== job) return;
    finish(done);
  } catch (e) {
    if (mine !== job) return;
    console.error(e); worker?.terminate(); worker = undefined;
    go('crop'); cropper.draw();
    say(/clear lines/.test((e as Error).message) ? 'There aren’t enough clear lines in this picture. Try a brighter photo, or crop closer to the face.' : `${(e as Error).message} Please try again.`);
  }
}

function finish({ portrait, strokes }: Extract<Tell, { type: 'done' }>) {
  const p = decode(portrait);
  go('done');
  $('summary').textContent = `Your browser found one unbroken line through ${strokes} strokes. ${p.n.toLocaleString('en')} harmonics get within 0.5% of it, and ${MAX_N.toLocaleString('en')} make it almost exact.`;
  player = mountViewer($('result'), p, { src: photo, alt: 'Your photo' });
  const box = $('share-box'), button = $<HTMLButtonElement>('share');
  box.hidden = true; button.hidden = false; button.disabled = false;
  button.onclick = async () => {
    button.disabled = true; button.textContent = 'Making a link…'; say('');
    try {
      const id = await share(portrait), url = linkFor(id);
      button.hidden = true; box.hidden = false;
      $('share-row').hidden = false; $('share-note').textContent = 'Anyone with this link can see the drawing. Your photo was not uploaded.';
      $<HTMLInputElement>('link').value = url; $<HTMLAnchorElement>('open-link').href = url;
      $('copy').onclick = async () => {
        try { await navigator.clipboard.writeText(url); $('copy').textContent = 'Copied'; } catch { $<HTMLInputElement>('link').select(); $('copy').textContent = 'Press Ctrl or ⌘ + C'; }
        setTimeout(() => { $('copy').textContent = 'Copy link'; }, 2000);
      };
      $('send').hidden = !navigator.share;
      $('send').onclick = () => { navigator.share({ title: 'A portrait drawn by one equation', url }).catch(() => {}); };
      deleteButton($('delete-box'), id, m => { $('share-row').hidden = true; $('delete-box').textContent = ''; $('share-note').textContent = m; button.hidden = false; });
      $('copy').focus();
    } catch (e) { say((e as Error).message); }
    finally { button.disabled = false; button.textContent = 'Share'; }
  };
}

const file = $<HTMLInputElement>('file');
file.onchange = () => { void open(file.files?.[0]); file.value = ''; };
$('upload').onclick = $('other').onclick = $('again').onclick = () => file.click();
$('generate').onclick = () => void generate();
$('cancel').onclick = () => { job++; worker?.terminate(); worker = undefined; go('crop'); cropper?.draw(); };
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drop'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drop'); });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('drop'); void open(e.dataTransfer?.files[0]); });
addEventListener('paste', e => { const f = [...(e.clipboardData?.files ?? [])].find(f => f.type.startsWith('image/')); if (f) void open(f); });
void showExample();
