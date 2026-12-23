/** Follows the device until the person picks a theme, then remembers it. The first paint is set in each page's <head>. */
export function setUpTheme(onchange: () => void) {
  const root = document.documentElement, dark = matchMedia('(prefers-color-scheme: dark)'), button = document.querySelector<HTMLButtonElement>('#theme')!;
  const label = () => button.setAttribute('aria-label', `Switch to ${root.dataset.theme === 'dark' ? 'light' : 'dark'} mode`);
  const apply = (t: string) => { root.dataset.theme = t; label(); onchange(); };
  button.onclick = () => { const t = root.dataset.theme === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('theme', t); } catch { /* private mode */ } apply(t); };
  dark.addEventListener('change', () => { let kept = null; try { kept = localStorage.getItem('theme'); } catch { /* private mode */ } if (!kept) apply(dark.matches ? 'dark' : 'light'); });
  label();
}
