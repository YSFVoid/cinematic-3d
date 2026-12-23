// Run from a project that has Playwright: captures a tiny page, replaces some frames, and checks the rest are untouched.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const page = `<canvas></canvas><script>
const canvas = document.querySelector('canvas'), blue = new URLSearchParams(location.search).get('blue');
window.renderFrame = ({ index, width, height }) => {
  if (index === 0) Object.assign(canvas, { width, height });
  const c = canvas.getContext('2d');
  c.fillStyle = 'rgb(' + index * 20 + ',0,' + blue + ')';
  c.fillRect(0, 0, width, height);
  return canvas;
};</script>`;
const server = createServer((_, reply) => reply.setHeader('content-type', 'text/html').end(page)).listen(0, '127.0.0.1');
await new Promise(done => server.once('listening', done));
const root = await mkdtemp(join(tmpdir(), 'capture-')), folder = join(root, 'frames');
const tool = fileURLToPath(new URL('capture.mjs', import.meta.url));
const run = (blue, count, ...mode) => new Promise(done => {
  const child = spawn(process.execPath, [tool, `http://127.0.0.1:${server.address().port}/?blue=${blue}`, folder, 32, 32, 24, count, ...mode]);
  let text = '';
  child.stdout.on('data', data => text += data);
  child.stderr.on('data', data => text += data);
  child.on('close', code => done({ code, text }));
});
const frames = async () => Promise.all((await readdir(folder)).filter(name => name.endsWith('.png')).sort().map(name => readFile(join(folder, name))));

try {
  const first = await run(0, 6);
  assert.equal(first.code, 0, first.text);
  const before = await frames();
  assert.equal(before.length, 6);

  const redo = await run(200, 6, '--redo=2-3');
  assert.equal(redo.code, 0, redo.text);
  const changed = (old, now) => now.flatMap((data, i) => data.equals(old[i]) ? [] : [i]);
  const after = await frames();
  assert.deepEqual(changed(before, after), [2, 3], 'only the named frames change');

  assert.equal((await run(100, 6, '--redo=5')).code, 0);
  assert.deepEqual(changed(after, await frames()), [5], 'one frame, including the last');

  const last = await frames();
  for (const [count, range] of [[6, '3-2'], [6, '4-6'], [6, 'x'], [7, '1-2']]) {
    assert.notEqual((await run(50, count, '--redo=' + range)).code, 0, `${range} of ${count} is refused`);
  }
  await rm(join(folder, 'frame-000004.png'));
  assert.match((await run(50, 6, '--redo=3-4')).text, /frame-000004\.png is not there yet/);
  const resumed = await run(0, 6, '--resume');
  assert.notEqual(resumed.code, 0, 'resume refuses when the last frame came from another scene');
  assert(last[0].equals((await frames())[0]));
  console.log('Capture, redo and their refusals work.');
} finally {
  server.close();
  await rm(root, { recursive: true });
}
