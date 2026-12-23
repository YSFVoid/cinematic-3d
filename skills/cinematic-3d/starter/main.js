import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { aim } from './lib/camera.js';
import { looks, makeFilm } from './lib/film.js';
import { makeFloor, makeStudio, studios } from './lib/studio.js';
import { film, FLOOR, makeSubject, METRES, STAGE, title, views } from './scene.js';

const find = selector => document.querySelector(selector);
const canvas = find('canvas'), query = new URLSearchParams(location.search), capture = query.has('capture');
const REFINE = 48; // samples a paused picture settles to

async function start() {
  document.title = title;
  const renderer = new T.WebGLRenderer({ canvas, powerPreference: 'high-performance' });
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(40, 1, .05, 120);
  const studio = makeStudio(renderer, scene, STAGE), floor = makeFloor(FLOOR), picture = makeFilm(renderer), subject = await makeSubject();
  scene.add(subject.group, floor.floor);

  const viewMenu = find('#camera'), lightMenu = find('#light'), lookMenu = find('#look');
  for (const [menu, names, wanted] of [[lightMenu, studios, 'light'], [lookMenu, looks, 'look'], [viewMenu, { Film: 1, ...views }, 'view']]) {
    if (!menu.length) for (const name of Object.keys(names)) menu.add(new Option(name, name));
    if (Object.hasOwn(names, query.get(wanted) ?? '')) menu.value = query.get(wanted);
    else if (wanted === 'look') menu.value = 'Commercial';
  }
  const light = () => floor.set(studio.set(lightMenu.value));
  light();

  let seconds = 0, paused = false, quality = 1, width = 1, height = 1, refined = 0;
  let lens = { radius: 0, focus: 1 }, view = views[viewMenu.value], clock = 0;
  const wall = () => { const now = new Date(); return (now - new Date(now).setHours(0, 0, 0, 0)) / 1000; }; // live views show the real time

  function resize(w, h) {
    const scale = capture ? 1 : Math.min(devicePixelRatio, Math.sqrt(1500000 / (w * h))) * (paused ? 1 : quality); // a still picture has time for full size
    [width, height] = [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))];
    camera.aspect = w / h;
    renderer.setSize(width, height, false);
    picture.resize(width, height);
    floor.resize(width, height);
  }

  function pose(time, light, sample) {
    camera.clearViewOffset();
    studio.turn(light, sample);
    if (!view) {
      const shot = film.direct(time);
      aim(camera, shot);
      lens = { radius: shot.mm / 1000 / shot.f / 2 / METRES, focus: shot.focus };
    } else {
      // OrbitControls owns the eye and target; aim keeps the lens fitted to the window.
      aim(camera, { mm: view.mm, eye: camera.position.clone(), look: controls.target });
      lens = { radius: view.mm / 1000 / view.f / 2 / METRES, focus: camera.position.distanceTo(controls.target) };
    }
  }

  // sample undefined draws one plain instant. Otherwise the camera takes that spot on the lens.
  function instant(time, sample) {
    const { floor: grounded, light } = subject.update(time, view, clock);
    pose(time, light, sample);
    if (sample !== undefined) picture.lens(camera, sample, lens);
    floor.floor.visible = grounded;
    if (grounded) floor.render(renderer, scene, camera);
    renderer.setRenderTarget(picture.instant);
    renderer.render(scene, camera);
  }

  function draw() {
    refined = 0;
    instant(seconds);
    picture.develop(looks[lookMenu.value], seconds % 7, false);
  }

  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enablePan: false, enableDamping: false, maxPolarAngle: Math.PI / 2 - .02 });
  function home() {
    if (!view) return;
    const [eye, look] = [new T.Vector3(...view.eye), new T.Vector3(...view.look)];
    Object.assign(controls, { minDistance: view.near, maxDistance: view.far });
    aim(camera, { mm: view.mm, eye, look });
    // On a narrow window the lens would have to widen, so step back instead and keep the perspective.
    const half = Math.atan(43.27 / (2 * view.mm * Math.hypot(1, camera.aspect)) * Math.min(1, camera.aspect));
    controls.target.copy(look);
    camera.position.copy(eye).sub(look).setLength(Math.min(view.far, Math.max(eye.distanceTo(look), view.keep / Math.sin(half)))).add(look);
    controls.update();
  }

  if (capture) {
    const samples = Number(query.get('samples') ?? 32), shutter = .5; // half the frame time, as a 180 degree shutter
    window.renderFrame = ({ index, seconds: at, fps, width: w, height: h }) => {
      if (index === 0) {
        resize(w, h);
        home();
      }
      picture.clear();
      for (let i = 0; i < samples; i++) {
        instant(film.hold(at + (i + .5) / samples * shutter / fps, at), i);
        picture.expose();
      }
      picture.develop(looks[lookMenu.value], index % 97, true);
      return canvas;
    };
    return;
  }

  find('#status').hidden = true;
  const nav = find('nav'), hint = find('#hint');
  nav.hidden = hint.hidden = false;
  if (matchMedia('(pointer: coarse)').matches) hint.textContent = 'Drag to orbit · Pinch to zoom';
  setTimeout(() => hint.style.opacity = 0, 5400);

  function hide(hidden) {
    nav.hidden = hint.hidden = hidden;
    find('#show').hidden = !hidden;
  }
  function toggle() {
    paused = !paused;
    refined = 0;
    find('#pause').classList.toggle('stopped', paused);
    find('#pause').setAttribute('aria-label', paused ? 'Play' : 'Pause');
    resize(innerWidth, innerHeight);
    draw();
  }
  function show(name) {
    if (viewMenu.value !== name || view !== views[name]) { // each view finds its own resolution
      quality = 1;
      resize(innerWidth, innerHeight);
    }
    viewMenu.value = name;
    view = views[name];
    home();
    draw();
  }
  function toOrbit() { // touching the film hands over the watch itself
    if (!view) show(Object.keys(views)[0]);
  }
  const reset = () => show(view ? viewMenu.value : Object.keys(views)[0]);
  find('#hide').onclick = () => hide(true);
  find('#show').onclick = () => hide(false);
  find('#pause').onclick = toggle;
  find('#reset').onclick = reset;
  viewMenu.onchange = () => show(viewMenu.value);
  lightMenu.onchange = () => { light(); draw(); };
  lookMenu.onchange = draw;
  canvas.addEventListener('pointerdown', toOrbit, { capture: true });
  canvas.addEventListener('wheel', toOrbit, { capture: true, passive: true });
  controls.addEventListener('change', () => { refined = 0; });

  function nudge(turn, lift, zoom = 1) {
    toOrbit();
    const s = new T.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
    s.set(s.radius * zoom, s.phi - lift, s.theta + turn).makeSafe();
    camera.position.setFromSpherical(s).add(controls.target);
    controls.update(); // applies the distance and angle limits
    refined = 0;
  }
  window.onkeydown = event => {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    const key = event.key.toLowerCase();
    if (key === 'h') return hide(!nav.hidden);
    if (key === 'r') return reset();
    if (event.target.matches('button,select,input')) return;
    const commands = { arrowleft: [-.08, 0], arrowright: [.08, 0], arrowup: [0, .05], arrowdown: [0, -.05], '+': [0, 0, .9], '-': [0, 0, 1.1] };
    if (Object.hasOwn(commands, key)) nudge(...commands[key]);
    if (key === ' ') toggle();
  };

  window.onresize = () => {
    if (!innerWidth || !innerHeight) return;
    resize(innerWidth, innerHeight);
    draw();
  };
  resize(innerWidth, innerHeight);
  home();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    viewMenu.value = Object.keys(views)[0];
    view = views[viewMenu.value];
    home();
    toggle();
  }
  clock = wall();
  subject.update(seconds, view, clock);
  renderer.setRenderTarget(picture.instant);
  renderer.compile(scene, camera); // includes hidden parts, which would otherwise stall when they first appear
  draw();

  let last, since = Infinity, frames = 0;
  document.onvisibilitychange = () => { last = undefined; };
  renderer.setAnimationLoop(now => {
    const delta = last === undefined ? 0 : Math.min((now - last) * .001, .1);
    last = now;
    if (delta === 0 || paused || document.hidden) [since, frames] = [now, 0];
    if (document.hidden) return;
    if (paused) { // a still picture keeps adding samples until it matches the film
      if (refined >= REFINE) return;
      if (refined === 0) picture.clear();
      instant(seconds, refined++);
      picture.expose();
      picture.develop(looks[lookMenu.value], seconds % 7, true);
      return;
    }
    seconds += delta;
    clock = wall();
    // An overloaded GPU runs smoothly for a while and then stalls, so judge by whole seconds of real time.
    frames++;
    if (now - since > 1200) {
      const each = (now - since) / frames;
      if (each > 21 && each < 1000 && quality > .45) {
        quality *= Math.max(.7, Math.sqrt(16 / each));
        resize(innerWidth, innerHeight);
      }
      [since, frames] = [now, 0];
    }
    draw();
  });
}
start().catch(error => {
  find('#status').hidden = false;
  find('#status').textContent = 'Could not start the scene. Open this file in a WebGL 2 browser with graphics acceleration enabled.';
  console.error(error);
});
