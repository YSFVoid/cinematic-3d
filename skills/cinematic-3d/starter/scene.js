import * as T from 'three';
import { dollyZoom, orbit, path, sequence } from './lib/camera.js';
import { brushed, carbon, glass, paint, polished } from './lib/materials.js';
import { turned } from './lib/shapes.js';

// Replace this file with your own subject. main.js needs exactly these exports.
export const title = 'Gyroscope';
export const METRES = .1;    // one scene unit in metres, so f-numbers blur by the right amount
export const FLOOR = { radius: 14, roughness: .22, reflect: .7 };
export const STAGE = { reach: 3 };       // the space that shadows cover
// Live views by name; the first one opens when the film is touched. near and far limit the zoom.
export const views = { Orbit: { eye: [2.6, 2.1, 4.6], look: [0, 1.28, 0], mm: 60, f: 11, keep: 1.62, near: 1.2, far: 12 } };

const TAU = 2 * Math.PI, HEART = 1.55; // height of the rotor
const at = [0, HEART, 0];

export const film = sequence([
  { seconds: 2.4, move: path([[1.25, 2.55, 1.75], [.55, 2.45, 2.0]], [[.30, 1.60, .1], [.02, 1.55, 0]]), mm: [80, 64], f: 11, focus: [[.42, 1.66, .3], [0, 1.6, .1]] },
  { seconds: 3.0, move: orbit({ at, radius: 3.4, height: [-.9, -.35], from: -62, to: -18 }), mm: 50, f: 16, keep: 1.12 },
  { seconds: 2.0, move: dollyZoom({ at, from: [1.6, 1.9, 2.4], to: [3.6, 2.4, 5.4], mm: 45 }), keep: .8, f: 16, ease: 'soft', whipOut: 14 },
  { seconds: 2.0, move: path([[-1.9, 4.6, 1.5], [-1.2, 3.7, 2.1]], [[0, 1.5, 0]]), mm: 60, f: 16, keep: 1.0, whipIn: 14, shake: .25 },
  { seconds: 3.6, move: orbit({ at: [[0, 1.45, 0], [0, 1.25, 0]], radius: [3.6, 6.2], height: [.15, .6], from: 40, to: 8 }), mm: 55, f: 16, keep: 1.5, ease: 'settle' },
]);

function ring(radius, width, depth, bevel = .014) {
  const [x, y] = [width / 2, depth / 2];
  return turned([[-x, -y + bevel], [-x + bevel, -y], [x - bevel, -y], [x, -y + bevel], [x, y - bevel], [x - bevel, y], [-x + bevel, y], [-x, y - bevel], [-x, -y + bevel]]
    .map(([a, b]) => [radius + a, b]));
}

function rod(radius, from, to, bevel = .008) {
  return turned([[0, from], [radius - bevel, from], [radius, from + bevel], [radius, to - bevel], [radius - bevel, to], [0, to]], 48);
}

function spokes(inner, outer, depth, count) {
  const shape = new T.Shape().absarc(0, 0, outer, 0, TAU);
  shape.holes.push(new T.Path().absarc(0, 0, .03, 0, TAU));
  for (let i = 0; i < count; i++) {
    const from = i / count * TAU + .16, to = (i + 1) / count * TAU - .16;
    shape.holes.push(new T.Path().absarc(0, 0, outer - .05, from + .1, to - .1).absarc(0, 0, inner, to, from, true).closePath());
  }
  return new T.ExtrudeGeometry(shape, { depth, bevelThickness: .01, bevelSize: .01, bevelSegments: 2, curveSegments: 40 }).translate(0, 0, -depth / 2).rotateX(-Math.PI / 2);
}

export function makeSubject() {
  const group = new T.Group(), outer = new T.Group(), inner = new T.Group(), rotor = new T.Group();
  const add = (parent, geometry, material, turn) => {
    const mesh = new T.Mesh(geometry, material);
    if (turn) mesh.rotation.set(...turn);
    mesh.castShadow = mesh.receiveShadow = !material.transparent;
    parent.add(mesh);
    return mesh;
  };
  const steel = brushed('steel', { about: [0, 1, 0], roughness: .26 }), brass = brushed('brass', { about: [0, 1, 0], roughness: .28 });
  const mirror = polished('steel'), gold = polished('gold', { roughness: .09 }), blue = paint(0x06183f);

  add(group, turned([[0, 0], [1.40, 0], [1.44, .03], [1.44, .15], [1.40, .19], [0, .19]]), blue);
  add(group, turned([[1.17, .19], [1.36, .19], [1.36, .215], [1.35, .225], [1.18, .225], [1.17, .215], [1.17, .19]]), steel);
  add(group, turned([[0, .19], [1.16, .19], [1.16, .2], [0, .2]]), carbon());
  add(group, turned([[.30, .2], [.30, .225], [.27, .25], [.15, .27], [.075, .36], [.06, .5], [.075, .535], [.075, .56], [0, .56]], 96), steel);
  for (let i = 0; i < 6; i++) add(group, rod(.026, .19, .24), gold).position.set(Math.sin(i / 6 * TAU) * 1.265, 0, Math.cos(i / 6 * TAU) * 1.265);

  const lie = [Math.PI / 2, 0, 0], across = [0, 0, Math.PI / 2];
  add(outer, ring(.93, .05, .15), steel, lie);
  add(outer, rod(.035, -1.0, -.94), gold);
  for (const side of [-1, 1]) {
    add(outer, rod(.052, .955, 1.0), gold, across).position.x = side < 0 ? 0 : 1.955;
    add(outer, rod(.018, .74, .96), mirror, across).position.x = side < 0 ? 0 : 1.70;
  }
  add(inner, ring(.755, .045, .11), gold, lie);
  for (const side of [-1, 1]) add(inner, rod(.045, .70, .75), mirror).scale.y = side;
  add(rotor, rod(.02, -.71, .71), mirror);
  add(rotor, ring(.535, .11, .20, .02), brass);
  add(rotor, spokes(.13, .49, .05, 6), steel);
  add(rotor, turned([[.02, -.11], [.075, -.11], [.09, -.095], [.09, .095], [.075, .11], [.02, .11]], 64), gold);
  inner.add(rotor);
  outer.add(inner);
  outer.position.y = HEART;
  group.add(outer);

  const dome = [[1.2, .225], [1.2, HEART]];
  for (let i = 1; i <= 40; i++) dome.push([1.2 * Math.cos(i / 40 * TAU / 4), HEART + 1.2 * Math.sin(i / 40 * TAU / 4)]);
  const cover = add(group, new T.LatheGeometry(dome.map(p => new T.Vector2(...p)), 128), glass({ density: .02, shine: .45 }));
  cover.renderOrder = 2;

  return {
    group, box: new T.Box3(new T.Vector3(-.95, .6, -.95), new T.Vector3(.95, 2.5, .95)),
    // view is a live view, or undefined during the film. Returns whether the floor shows and how far the lights have swung, in degrees.
    update(seconds, view) { // whole turns per film length, so the loop has no seam in the mechanism
      const turn = seconds / film.length * TAU;
      outer.rotation.y = turn;
      inner.rotation.x = .42 * Math.sin(2 * turn) + .5;
      rotor.rotation.y = turn * 11;
      return { floor: true, light: view ? 0 : -50 + 100 * (seconds / film.length) };
    },
  };
}
