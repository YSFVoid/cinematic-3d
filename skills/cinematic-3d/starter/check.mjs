// npm run check: reviews the shot list, then opens the built file and exercises every control at desktop and phone sizes.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { review } from './lib/camera.js';
import { film, makeSubject, views } from './scene.js';

const { box } = await makeSubject();
for (const [name, aspect] of [['landscape', 16 / 9], ['portrait', 9 / 16]]) {
  const notes = review(film, { subject: box, aspect });
  console.log(`Shots, ${name}:`, notes.length ? '\n  ' + notes.join('\n  ') : 'nothing to correct');
}

const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu'] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 810 }, hasTouch: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => ['error', 'warning'].includes(m.type()) && errors.push(m.text()));
  await page.goto(pathToFileURL(resolve('scene.html')).href);
  await page.locator('nav').waitFor();
  await page.waitForTimeout(3000);
  async function settle() { // a paused picture keeps refining; return it once it stops changing
    for (let old, i = 0; i < 40; i++) {
      await page.waitForTimeout(400);
      const now = await page.screenshot();
      if (old?.equals(now)) return now;
      old = now;
    }
    assert.fail('a paused picture never settles');
  }

  for (const view of ['Film', ...Object.keys(views)]) {
    await page.selectOption('#camera', view);
    await page.waitForTimeout(4000); // let the resolution adapt
    const [rate, worst, size] = await page.evaluate(() => new Promise(done => {
      let first, last, frames = 0, worst = 0;
      requestAnimationFrame(function tick(now) {
        first ??= now;
        worst = Math.max(worst, now - (last ?? now));
        last = now;
        if (now - first < 4000) return frames++, requestAnimationFrame(tick);
        const { width, height } = document.querySelector('canvas');
        done([frames / (now - first) * 1000, worst, width + 'x' + height]);
      });
    }));
    console.log(`${view.padEnd(8)} ${rate.toFixed(0)} frames per second, longest wait ${worst.toFixed(0)} ms, drawn at ${size}`);
  }

  await page.click('#pause');
  await page.click('#reset');
  const home = await settle();
  for (let i = 0; i < 2; i++) { // the second round checks that reset leaves the controls usable
    await page.mouse.move(500, 400);
    await page.mouse.down();
    await page.mouse.move(700, 330, { steps: 4 });
    await page.mouse.up();
    assert(!home.equals(await settle()), 'dragging moves the camera');
    let back = false; // a graphics driver can spoil a few pixels once, a broken reset fails every time
    for (let tries = 0; tries < 3 && !back; tries++) {
      await page.click('#reset');
      back = home.equals(await settle());
    }
    assert(back, 'reset returns to the first view');
  }
  for (const menu of ['#light', '#look']) for (const name of await page.locator(menu + ' option').allTextContents()) {
    const before = await page.locator(menu).inputValue();
    if (name === before) continue;
    const old = await page.screenshot();
    await page.selectOption(menu, name);
    await page.waitForTimeout(200);
    assert(!old.equals(await page.screenshot()), name + ' changes the picture');
  }
  await page.click('#pause');

  await page.setViewportSize({ width: 375, height: 810 });
  await page.tap('#hide');
  assert(!await page.locator('nav').isVisible());
  await page.tap('#show');
  await page.setViewportSize({ width: 320, height: 560 });
  const nav = await page.locator('nav').boundingBox();
  assert(nav.x >= 0 && nav.x + nav.width <= 320 && nav.y + nav.height <= 560, 'controls fit a small phone');
  assert.deepEqual(errors, []);
  console.log('All controls passed.');
} finally {
  await browser.close();
}
