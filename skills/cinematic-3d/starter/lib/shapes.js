import * as T from 'three';

// Outlines are drawn on a plan seen from +y with x to the right and y up. Plan y becomes world -z, so a plan angle is a rotation about y.
const TAU = 2 * Math.PI;

// A turned part from its [radius, height] outline, drawn upwards on the outside, with a crisp edge at every point.
export function turned(points, sides = 160) {
  const doubled = points.flatMap((p, i) => i && i < points.length - 1 ? [p, p] : [p]).map(p => new T.Vector2(...p));
  const geometry = new T.LatheGeometry(doubled, sides), { normal } = geometry.attributes;
  for (let i = 0, at = 0; i <= sides; i++) for (let j = 0; j < doubled.length; j++, at++) {
    const [a, b] = [points[j >> 1], points[(j >> 1) + 1]], turn = i / sides * TAU, long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    normal.setXYZ(at, (b[1] - a[1]) / long * Math.sin(turn), (a[0] - b[0]) / long, (b[1] - a[1]) / long * Math.cos(turn));
  }
  return geometry;
}

export function circle(x, y, radius, count = 48) {
  return Array.from({ length: count }, (_, i) => [x + radius * Math.cos(i / count * TAU), y + radius * Math.sin(i / count * TAU)]);
}

// Tooth 0 sits at angle 0, so meshing gears can be phased by calculation.
export function gear(teeth, radius, { tall = 2.1 / teeth * radius, top = .34, root = .62, lean = 0 } = {}) {
  const step = TAU / teeth, points = [];
  for (let i = 0; i < teeth; i++) for (const [turn, far] of [[-.5 * root, -.55], [-.27, 0], [-.5 * top * .7 + lean, .38], [0 + lean, .45], [.5 * top * .7 + lean, .38], [.27, 0], [.5 * root, -.55]])
    points.push([(radius + far * tall) * Math.cos((i + turn) * step), (radius + far * tall) * Math.sin((i + turn) * step)]);
  return points;
}

// Openings that leave straight arms between a hub and a rim.
export function windows(arms, inner, outer, width) {
  return Array.from({ length: arms }, (_, i) => {
    const [from, to] = [i / arms * TAU, (i + 1) / arms * TAU], out = Math.asin(width / 2 / outer), near = Math.asin(width / 2 / inner), points = [];
    for (let j = 0; j <= 20; j++) points.push([outer, from + out + (to - from - 2 * out) * j / 20]);
    for (let j = 12; j >= 0; j--) points.push([inner, from + near + (to - from - 2 * near) * j / 12]);
    return points.map(([r, a]) => [r * Math.cos(a), r * Math.sin(a)]);
  });
}

// Signed distances: negative inside. blend rounds the inner corner where two shapes join.
export const disc = (x, y, r) => (px, py) => Math.hypot(px - x, py - y) - r;
export function bar([ax, ay], [bx, by], ra, rb = ra) {
  const dx = bx - ax, dy = by - ay, long = dx * dx + dy * dy;
  return (x, y) => {
    const k = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / long));
    return Math.hypot(x - ax - k * dx, y - ay - k * dy) - ra - (rb - ra) * k;
  };
}
export const join = (blend, ...parts) => (x, y) => parts.map(p => p(x, y)).reduce((a, b) => {
  const h = Math.max(blend - Math.abs(a - b), 0);
  return Math.min(a, b) - h * h / (4 * blend);
});
export const cut = (shape, ...tools) => (x, y) => Math.max(shape(x, y), ...tools.map(t => -t(x, y)));

// Walks the zero line of a signed distance and returns closed loops, the outer outline first.
export function outline(shape, size, step = .012) {
  const n = Math.ceil(2 * size / step), at = i => -size + i * step, row = n + 1, value = new Float64Array(row * row), next = new Map(), spots = new Map();
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) value[j * row + i] = shape(at(i), at(j)) || 1e-9;
  const edges = [[0, 0, 1, 0], [1, 0, 1, 1], [1, 1, 0, 1], [0, 1, 0, 0]];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const ins = [], outs = [];
    for (const [ax, ay, bx, by] of edges) { // anticlockwise round the cell
      const a = value[(j + ay) * row + i + ax], b = value[(j + by) * row + i + bx];
      if (a < 0 === b < 0) continue;
      const one = (j + ay) * row + i + ax, two = (j + by) * row + i + bx, key = Math.min(one, two) + (Math.abs(one - two) === 1 ? .25 : .5), k = a / (a - b);
      spots.set(key, [at(i + ax + (bx - ax) * k), at(j + ay + (by - ay) * k)]);
      (a < 0 ? outs : ins).push(key);
    }
    outs.forEach((key, k) => next.set(key, ins[(k + (outs.length > 1 ? 1 : 0)) % ins.length]));
  }
  const loops = [];
  while (next.size) {
    const first = next.keys().next().value, loop = [];
    for (let key = first; next.has(key);) {
      const p = spots.get(key), last = loop.at(-1), then = next.get(key);
      if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > step * .5) loop.push(p);
      next.delete(key);
      key = then;
    }
    if (loop.length > 5) loops.push(loop);
  }
  return loops.sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
}

const area = loop => loop.reduce((sum, [x, y], i) => { const [u, v] = loop[(i + 1) % loop.length]; return sum + x * v - u * y; }, 0) / 2;

// A flat part with mirror-bevelled edges. loops: the outer outline, then holes. Material 0 is the faces, 1 the edges.
export function plate(loops, low, high, bevel = .01) {
  const position = [], normal = [], faces = [], sides = [], rims = [[], []];
  const vertex = (p, n) => (position.push(p[0], p[1], -p[2]), normal.push(n[0], n[1], -n[2]), position.length / 3 - 1);
  loops.forEach((raw, which) => {
    const loop = area(raw) > 0 === (which === 0) ? raw : [...raw].reverse(), count = loop.length;
    const out = loop.map(([x, y], i) => { const [u, v] = loop[(i + 1) % count], long = Math.hypot(u - x, v - y) || 1; return [(v - y) / long, (x - u) / long]; });
    const corner = loop.map((_, i) => { const a = out[(i + count - 1) % count], b = out[i], s = [a[0] + b[0], a[1] + b[1]], long = Math.hypot(...s) || 1; return { n: [s[0] / long, s[1] / long], spread: long / 2 }; });
    const inner = loop.map(([x, y], i) => { const { n, spread } = corner[i], far = bevel / Math.max(spread, .5); return [x - n[0] * far, y - n[1] * far]; });
    const half = Math.SQRT1_2;
    for (const [a, b, ha, hb, tilt] of [[loop, inner, high - bevel, high, half], [loop, loop, low + bevel, high - bevel, 0], [inner, loop, low, low + bevel, -half]]) for (let i = 0; i < count; i++) {
      const j = (i + 1) % count, flat = tilt ? half : 1, quad = [];
      for (const [k, list, h] of [[i, a, ha], [j, a, ha], [j, b, hb], [i, b, hb]]) {
        const n = corner[k].spread > .94 ? corner[k].n : out[i]; // sharper than 40 degrees stays a hard corner
        quad.push(vertex([list[k][0], h, list[k][1]], [n[0] * flat, tilt, n[1] * flat]));
      }
      sides.push(quad[0], quad[1], quad[2], quad[0], quad[2], quad[3]);
    }
    rims[0].push(inner);
  });
  const flat = rims[0].map(loop => loop.map(p => new T.Vector2(...p))), all = rims[0].flat();
  const triangles = T.ShapeUtils.triangulateShape(flat[0], flat.slice(1));
  for (const [h, up] of [[high, 1], [low, -1]]) {
    const start = position.length / 3;
    for (const [x, y] of all) vertex([x, h, y], [0, up, 0]);
    for (const [a, b, c] of triangles) up > 0 ? faces.push(start + a, start + b, start + c) : faces.push(start + a, start + c, start + b);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
  geometry.setIndex([...faces, ...sides]);
  geometry.addGroup(0, faces.length, 0);
  geometry.addGroup(faces.length, sides.length, 1);
  return geometry;
}

// Carries a cross-section along a path in the plane x = 0. path(k) gives { at: [y, z], width, thick } for k from 0 to 1.
// The section is a slab with rounded sides; round 1 makes it an ellipse-like bar, 0 a sharp one.
export function sweep(path, { steps = 120, round = .5, x = 0 } = {}) {
  const ring = [];
  for (const [sx, sy, from] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= 5; i++) ring.push([sx, sy, (from + i / 5) * TAU / 4]);
  const position = [], index = [], size = ring.length;
  for (let i = 0; i <= steps; i++) {
    const { at: [y, z], width, thick } = path(i / steps), before = path(Math.max(0, i / steps - 1e-3)).at, after = path(Math.min(1, i / steps + 1e-3)).at;
    const long = Math.hypot(after[0] - before[0], after[1] - before[1]), up = [(after[1] - before[1]) / long, -(after[0] - before[0]) / long], r = Math.min(width, thick) / 2 * round;
    for (const [sx, sy, turn] of ring) {
      const across = sx * (width / 2 - r) + r * Math.cos(turn), rise = sy * (thick / 2 - r) + r * Math.sin(turn);
      position.push(x + across, y + up[0] * rise, z + up[1] * rise);
    }
    if (i < steps) for (let j = 0; j < size; j++) {
      const a = i * size + j, b = i * size + (j + 1) % size;
      index.push(a, b, a + size, b, b + size, a + size);
    }
  }
  for (const end of [0, steps]) { // own vertices, so the ends stay flat
    const start = position.length / 3;
    position.push(...position.slice(end * size * 3, (end + 1) * size * 3));
    for (let j = 1; j < size - 1; j++) end ? index.push(start, start + j, start + j + 1) : index.push(start, start + j + 1, start + j);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
