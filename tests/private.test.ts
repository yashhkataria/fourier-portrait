import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const src = (f: string) => readFileSync(f, 'utf8');

// Nobody, including the person who uploads the photo, should see the drawing the route was planned from.
it('never sends the line art to the page', () => {
  const worker = src('src/worker.ts'), done = /tell\(\{ type: 'done',([^}]*)\}\)/.exec(worker)![1];
  expect(done.split(',').map(s => s.trim().split(':')[0])).toEqual(['portrait', 'strokes', 'length', 'ms']);
  expect(worker.match(/postMessage/g)).toHaveLength(1);
  for (const page of ['src/create.ts', 'src/view.ts', 'src/lib/viewer.ts', 'src/lib/player.ts']) expect(src(page)).not.toMatch(/lib\/(lines|route)|\.\/(lines|route)/);
  for (const page of ['index.html', 'view.html']) expect(src(page)).not.toMatch(/line.?art/i);
});

it('never sends the photo to the server', () => {
  expect(src('src/lib/shares.ts').match(/body: (\w+)/g)).toEqual(['body: portrait']);
  expect(src('src/create.ts')).not.toMatch(/fetch\([^)]*method/);
});
