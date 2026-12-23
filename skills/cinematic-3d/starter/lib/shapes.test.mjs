// node lib/shapes.test.mjs: every builder must give a closed solid of the right volume with outward normals.
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { circle, cut, disc, gear, outline, plate, sweep, turned, windows } from './shapes.js';

function volume(geometry) {
  const g = geometry.toNonIndexed(), { position, normal } = g.attributes, [a, b, c, n] = [0, 0, 0, 0].map(() => new Vector3());
  let sum = 0;
  for (let i = 0; i < position.count; i += 3) {
    [a, b, c].forEach((v, k) => v.fromBufferAttribute(position, i + k));
    sum += a.dot(n.crossVectors(b, c)) / 6;
    const face = b.clone().sub(a).cross(c.clone().sub(a));
    if (face.length() > 1e-7) assert(face.normalize().dot(n.fromBufferAttribute(normal, i)) > .3, 'a normal points into the solid');
  }
  return sum;
}
const close = (a, b, slack) => assert(Math.abs(a / b - 1) < slack, `${a} is not near ${b}`);

const loops = outline(cut(disc(0, 0, 1), disc(.3, 0, .3)), 1.2);
assert.equal(loops.length, 2);
close(volume(plate(loops, 0, .1, .001)), Math.PI * .91 * .1, .01);
close(volume(plate([circle(0, 0, 1, 200)], 0, 1, .001)), Math.PI, .01);
assert(volume(plate([gear(80, .56), ...windows(5, .1, .45, .05)], 0, .05, .004)) > .015);
close(volume(sweep(k => ({ at: [0, k * 2], width: 1, thick: .4 }))), .8, .05);
close(volume(turned([[0, 0], [1, 0], [1, 1], [0, 1]])), Math.PI, .01);
console.log('Shapes are closed and face outwards.');
