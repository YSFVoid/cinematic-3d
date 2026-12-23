import { mkdir, readdir, readFile, rename, statfs, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const usage = `node capture.mjs URL NEW_DIRECTORY WIDTH HEIGHT FPS FRAME_COUNT            write every frame
node capture.mjs URL SAME_DIRECTORY WIDTH HEIGHT FPS FRAME_COUNT --resume   continue an interrupted capture
node capture.mjs URL SAME_DIRECTORY WIDTH HEIGHT FPS FRAME_COUNT --redo=442-503   replace only these frames
node capture.mjs URL - WIDTH HEIGHT FPS FRAME_COUNT --probe                 time a few frames, write nothing`;
const args = process.argv.slice(2);
if (args.length === 1 && args[0] === '--help') {
  console.log(usage);
  process.exit(0);
}

const [address, directory] = args;
const [width, height, fps, count] = args.slice(2, 6).map(Number);
const redo = /^--redo=(\d+)(?:-(\d+))?$/.exec(args[6]);
const mode = redo ? '--redo' : args[6];
const from = Number(redo?.[1]), to = Number(redo?.[2] ?? redo?.[1]);
if (args.length < 6 || args.length > 7 || !directory || ![undefined, '--probe', '--resume', '--redo'].includes(mode) ||
    (redo && !(from <= to && to < count)) ||
    ![width, height, count].every(n => Number.isSafeInteger(n) && n > 0) ||
    !Number.isFinite(fps) || fps <= 0) {
  throw new Error(usage);
}

const url = new URL(address);
if (!['http:', 'https:'].includes(url.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
  throw new Error('Use the local project URL on localhost, 127.0.0.1 or [::1].');
}
url.searchParams.set('capture', '1');

const output = resolve(directory);
const settings = JSON.stringify({ path: url.pathname + url.search, width, height, fps, count });
const nameOf = index => 'frame-' + String(index).padStart(6, '0') + '.png';

// Frames are complete once renamed, so the first missing number is where an interrupted run stopped.
let done = 0;
if (mode === '--resume') {
  if (await readFile(join(output, 'capture.json'), 'utf8') !== settings) {
    throw new Error('These frames were captured with other settings: ' + await readFile(join(output, 'capture.json'), 'utf8'));
  }
  const files = new Set(await readdir(output));
  while (files.has(nameOf(done))) done++;
  if (done >= count) {
    console.log('All ' + count + ' frames are already there.');
    process.exit(0);
  }
}

if (redo) {
  // The address may differ, since a changed scene or sample count is the reason to redo.
  const before = JSON.parse(await readFile(join(output, 'capture.json'), 'utf8'));
  if (before.width !== width || before.height !== height || before.fps !== fps || before.count !== count) {
    throw new Error('These frames were captured with another size, rate or count: ' + JSON.stringify(before));
  }
  const files = new Set(await readdir(output));
  for (let index = from; index <= to; index++) {
    if (!files.has(nameOf(index))) throw new Error(nameOf(index) + ' is not there yet. Finish the capture with --resume first.');
  }
}

// Use the browser version installed by the scene project.
const projectRequire = createRequire(resolve('package.json'));
const { chromium } = projectRequire('playwright');
// Headless Chromium falls back to slow software rendering on Windows unless Direct3D is requested.
const browser = await chromium.launch(process.platform === 'win32' ? { args: ['--use-angle=d3d11', '--enable-gpu'] } : {});
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  const response = await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  if (!response?.ok()) throw new Error('Cannot load scene. HTTP ' + response?.status());
  try {
    await page.waitForFunction(() => typeof window.renderFrame === 'function');
  } catch (error) {
    throw new Error(errors.join('\n') || 'Timed out waiting for window.renderFrame', { cause: error });
  }

  const renderer = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown';
  });
  console.log('Renderer: ' + renderer);
  if (/swiftshader|llvmpipe|basic render/i.test(renderer)) console.log('This is software rendering. Expect it to be many times slower than a GPU.');

  async function render(index) {
    const frame = { index, seconds: index / fps, fps, count, width, height };
    const data = await page.evaluate(async frame => {
      let timeout;
      try {
        const deadline = new Promise((_, reject) => {
          timeout = setTimeout(() => reject(new Error('Frame timed out: ' + frame.index)), 60000);
        });
        const canvas = await Promise.race([window.renderFrame(frame), deadline]);
        if (!(canvas instanceof HTMLCanvasElement)) {
          throw new Error('renderFrame must return the rendered HTML canvas.');
        }
        if (canvas.width !== frame.width || canvas.height !== frame.height) {
          throw new Error('Unexpected drawing buffer: ' + canvas.width + 'x' + canvas.height);
        }
        return canvas.toDataURL('image/png');
      } finally {
        clearTimeout(timeout);
      }
    }, frame);
    if (errors.length) throw new Error('Frame ' + index + ': ' + errors.join('\n'));
    if (!data.startsWith('data:image/png;base64,')) throw new Error('Empty canvas at frame ' + index);
    return Buffer.from(data.split(',')[1], 'base64');
  }

  // Scenes size themselves on frame 0, so every mode starts there. It also compiles the shaders.
  let first = await render(0);

  const sample = [...new Set([.1, .3, .5, .7, .9].map(at => Math.floor(at * count)))];
  let bytes = 0, slowest = 0;
  const began = performance.now();
  if (!mode || mode === '--probe') {
    for (const index of sample) {
      const start = performance.now();
      bytes = Math.max(bytes, (await render(index)).length);
      slowest = Math.max(slowest, performance.now() - start);
    }
    const each = (performance.now() - began) / sample.length;
    const disk = await statfs(mode === '--probe' ? '.' : resolve(output, '..'));
    const free = disk.bavail * disk.bsize, need = bytes * count;
    console.log(`About ${(each / 1000).toFixed(2)} s per frame (slowest ${(slowest / 1000).toFixed(2)}), ${Math.ceil(each * count / 60000)} min for ${count} frames, up to ${(need / 1e9).toFixed(1)} GB of PNG, ${(free / 1e9).toFixed(1)} GB free.`);
    if (mode !== '--probe') {
      if (need > free - 2e9) throw new Error('Not enough disk space to keep 2 GB free.');
      await mkdir(output);
      await writeFile(join(output, 'capture.json'), settings);
      first = await render(0); // the samples moved time forward; stateful scenes restart at 0
    }
  } else if (done > 0) {
    // Continuing is only honest when the scene still draws the last saved frame identically.
    const last = done - 1;
    if (!(await render(last)).equals(await readFile(join(output, nameOf(last))))) {
      throw new Error('Frame ' + last + ' no longer renders the same. The scene changed or depends on earlier frames. Capture again into a new directory.');
    }
    console.log('Frame ' + last + ' matches. Continuing from frame ' + done + '.');
  }

  if (mode !== '--probe') {
    const start = redo ? from : done, end = redo ? to + 1 : count;
    for (let index = start; index < end; index++) {
      const path = join(output, nameOf(index));
      await writeFile(path + '.part', index === 0 ? first : await render(index));
      await rename(path + '.part', path);
    }
    console.log('Captured ' + (end - start) + ' frames at ' + fps + ' fps in ' + output);
  }
} finally {
  await browser.close();
}
