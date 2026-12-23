/** Delete keys for portraits shared from this browser. They exist nowhere else. */
const read = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem('shares') ?? '{}'); } catch { return {}; } };
const write = (s: Record<string, string>) => { try { localStorage.setItem('shares', JSON.stringify(s)); } catch { /* private mode */ } };

export const keyFor = (id: string): string | undefined => read()[id];
export const linkFor = (id: string) => `${location.origin}/p/${id}`;

async function ask(url: string, init: RequestInit): Promise<any> {
  let r: Response;
  try { r = await fetch(url, init); } catch { throw new Error('You seem to be offline. Please try again.'); }
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(body.error ?? 'Something went wrong. Please try again.'), { status: r.status });
  return body;
}

export async function share(portrait: Uint8Array): Promise<string> {
  const { id, key } = await ask('/api/portraits', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: portrait as BodyInit });
  write({ ...read(), [id]: key });
  return id;
}

async function remove(id: string): Promise<boolean> {
  let purged = true;
  try { ({ purged } = await ask(`/api/portraits?id=${id}`, { method: 'DELETE', headers: { Authorization: `Bearer ${keyFor(id)}` } })); }
  catch (e) { if ((e as { status?: number }).status !== 404) throw e; }
  const { [id]: _, ...rest } = read();
  write(rest);
  return purged;
}

/** A delete button that asks once more before it acts. */
export function deleteButton(host: HTMLElement, id: string, done: (message: string) => void) {
  const idle = () => {
    host.innerHTML = '<button class="link" id="delete">Delete this portrait</button>';
    host.querySelector<HTMLElement>('#delete')!.onclick = sure;
  };
  const sure = () => {
    host.innerHTML = '<span>The link will stop working for everyone.</span> <button class="link" id="delete-yes">Delete</button> <button class="link" id="delete-no">Keep it</button>';
    host.querySelector<HTMLElement>('#delete-no')!.onclick = idle;
    const yes = host.querySelector<HTMLButtonElement>('#delete-yes')!;
    yes.focus();
    yes.onclick = async () => {
      yes.disabled = true;
      try { done(await remove(id) ? 'Deleted. The link no longer works.' : 'Deleted. Copies already opened by others can take up to a day to disappear.'); }
      catch (e) { idle(); host.append(' ' + (e as Error).message); }
    };
  };
  idle();
}
