// node lib/test.mjs: checks the camera and lens mathematics. Needs no browser.
import assert from 'node:assert/strict';
import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { aim, dollyZoom, orbit, path, review, sequence, track } from './camera.js';
import { makeFilm } from './film.js';

const close = (a, b, slack = 1e-6) => assert(Math.abs(a - b) < slack, `${a} is not ${b}`);
const camera = new PerspectiveCamera(50, 16 / 9, .1, 100);
const width = p => new Vector3(1, 0, 0).applyQuaternion(camera.quaternion).add(p).project(camera).x - p.clone().project(camera).x;

{ // uneven points still give a steady speed, and shots join in order
  const film = sequence([{ seconds: 1, move: path([[0, 1, 0], [1, 1, 0], [10, 1, 0]], [[0, 0, -5]]) }, { seconds: 2, move: orbit({ radius: 4, from: 0, to: 90 }) }]);
  close(film.direct(.5).eye.x, 5, .1);
  close(film.direct(3 - 1e-9).eye.x, 4);
  assert.deepEqual([film.length, film.direct(.99).index, film.direct(1).index, film.direct(3.5).index], [3, 0, 1, 0]);
  assert.deepEqual([[.995, .99], [1.01, .99], [1.01, 1], [1.01, 1 - 1e-9], [3.01, 3]].map(([t, from]) => film.direct(film.hold(t, from)).index), [0, 0, 1, 1, 0]);
}
{ // a dolly zoom holds the subject's size in both orientations
  const film = sequence([{ seconds: 1, move: dollyZoom({ at: [0, 1, 0], from: [0, 1, 3], to: [2, 2, 9], mm: 35 }) }]);
  for (const aspect of [16 / 9, 9 / 16]) {
    camera.aspect = aspect;
    const sizes = [0, .5, .999].map(t => { aim(camera, film.direct(t)); return width(new Vector3(0, 1, 0)); });
    sizes.forEach(size => close(size / sizes[0], 1, .01));
  }
}
{ // tracking keeps its place beside a subject that travels and turns
  const film = sequence([{ seconds: 2, move: track(t => ({ position: new Vector3(t * 10, 0, 0), heading: Math.PI / 2 }), [[0, 1, -4]]) }]);
  close(film.direct(1).eye.x, 6);
  close(film.direct(1).eye.z, 0);
}
{ // keep shows the whole subject on a narrow picture
  camera.aspect = 9 / 16;
  aim(camera, { eye: new Vector3(0, 0, 5), look: new Vector3(), mm: 100, keep: 1 });
  assert(new Vector3(.97, 0, 0).project(camera).x < 1);
}
{ // the review finds the mistakes it is meant to find, and passes a sound film
  const subject = new Box3(new Vector3(-1, 0, -1), new Vector3(1, 2, 1)), still = (eye, look = [0, 1, 0]) => ({ seconds: 1, move: path([eye], [look]) });
  const faults = (shots, solids) => review(sequence(shots), { subject, solids }).join('\n');
  assert.equal(faults([still([0, 1, 8]), still([6, 2, 2])]), '');
  assert.match(faults([still([0, -1, 8])]), /ground/);
  assert.match(faults([still([0, 1, 8], [0, 1, 20])]), /out of the picture/);
  assert.match(faults([still([0, 1, 8]), still([1, 1, 8])]), /reads as a jump/);
  assert.match(faults([still([0, 1, 8])], [new Box3(new Vector3(-1, 0, 7), new Vector3(1, 2, 9))]), /inside an object/);
  assert.match(faults([{ seconds: .1, move: orbit({ at: [0, 1, 0], radius: 8, from: 0, to: 90 }) }]), /degrees in one frame/);
}
{ // through every point of the lens the plane of focus lands on one spot, and nearer things do not
  const film = makeFilm(null), spread = [[], []], eye = new Vector3(1, 2, 8), forward = new Vector3(0, 1, 0).sub(eye).normalize(), side = new Vector3(0, 1, 0).cross(forward);
  film.resize(1e6, 1e6); // makes the sub-pixel shift negligible
  camera.lookAt(0, 1, 0);
  for (let i = 0; i < 16; i++) {
    camera.position.copy(eye);
    camera.lookAt(0, 1, 0);
    camera.updateMatrixWorld();
    film.lens(camera, i, { radius: .2, focus: 6 });
    camera.updateMatrixWorld(); // the renderer does this too
    [6, 3].forEach((far, j) => spread[j].push(eye.clone().addScaledVector(forward, far).addScaledVector(side, .4).project(camera).x));
  }
  const range = list => Math.max(...list) - Math.min(...list);
  assert(range(spread[0]) < 1e-4 && range(spread[1]) > .02);
}
console.log('Camera and lens mathematics hold.');
