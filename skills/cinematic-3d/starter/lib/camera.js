import { Box3, CatmullRomCurve3, MathUtils, PerspectiveCamera, Vector3 } from 'three';

// A shot is { seconds, move, mm, f, focus, ease, keep, shake, roll, whipIn, whipOut }. See references/library.md.
const { clamp, degToRad, lerp, radToDeg, smootherstep } = MathUtils;
const point = p => p.isVector3 ? p.clone() : new Vector3(...p);
const between = (value, k) => Array.isArray(value) ? lerp(value[0], value[1], k) : value;
const up = new Vector3(0, 1, 0);
const WHIP = .2; // seconds

const eases = {
  linear: k => k,
  soft: k => smootherstep(k, 0, 1),
  settle: k => 1 - (1 - k) ** 3,
  launch: k => k ** 3,
};

function along(points) {
  if (points.length === 1) return () => point(points[0]);
  const curve = new CatmullRomCurve3(points.map(point), false, 'centripetal');
  return k => curve.getPointAt(k); // by arc length, so uneven points do not change the speed
}

// Dolly, truck, crane or fly-through: the eye and the point it looks at each follow a list of positions.
export function path(eyes, looks) {
  const eye = along(eyes), look = along(looks);
  return k => ({ eye: eye(k), look: look(k) });
}

// Angles in degrees: 0 looks from +z, 90 from +x. radius, height and at can each be a [start, end] pair.
export function orbit({ at = [0, 0, 0], radius, height = 0, from, to }) {
  const centre = along(Array.isArray(at[0]) ? at : [at]);
  return k => {
    const look = centre(k), turn = degToRad(lerp(from, to, k)), far = between(radius, k);
    return { look, eye: new Vector3(Math.sin(turn) * far, between(height, k), Math.cos(turn) * far).add(look) };
  };
}

// The subject keeps its size while the background grows or shrinks behind it.
export function dollyZoom({ at, from, to, mm }) {
  const look = point(at), start = point(from), end = point(to), first = start.distanceTo(look);
  return k => {
    const eye = start.clone().lerp(end, k);
    return { eye, look: look.clone(), mm: mm * eye.distanceTo(look) / first };
  };
}

// Travels with something that moves. subject(seconds) returns { position, heading } with heading in radians about y.
export function track(subject, offsets, looks = [[0, 0, 0]]) {
  const offset = along(offsets), look = along(looks);
  return (k, seconds) => {
    const { position, heading = 0 } = subject(seconds);
    const place = v => v.applyAxisAngle(up, heading).add(position);
    return { eye: place(offset(k)), look: place(look(k)) };
  };
}

export function sequence(shots) {
  const ends = [];
  for (const { seconds } of shots) ends.push((ends.at(-1) ?? 0) + seconds);
  const length = ends.at(-1);
  function direct(time) {
    const t = MathUtils.euclideanModulo(time, length);
    const index = ends.findIndex(end => t < end), shot = shots[index];
    const local = t - (ends[index] - shot.seconds);
    const k = (typeof shot.ease === 'function' ? shot.ease : eases[shot.ease ?? 'linear'])(clamp(local / shot.seconds, 0, 1));
    const { eye, look, mm = between(shot.mm ?? 50, k) } = shot.move(k, t);

    const sway = (shot.shake ?? 0) * .5; // degrees, from slow drift and quicker tremor
    let yaw = sway * (Math.sin(t * 2.3) + .45 * Math.sin(t * 7.1 + 1) + .2 * Math.sin(t * 17.3));
    const pitch = sway * (Math.sin(t * 1.9 + 2) + .45 * Math.sin(t * 8.3) + .2 * Math.sin(t * 19.1 + 3));
    const left = shot.seconds - local;
    if (shot.whipOut && left < WHIP) yaw += shot.whipOut * (1 - left / WHIP) ** 2;
    if (shot.whipIn && local < WHIP) yaw -= shot.whipIn * (1 - local / WHIP) ** 2;
    const toward = look.clone().sub(eye);
    // Focus before the shake moves the aim, or the plane of focus would tremble too.
    const focus = shot.focus ? along(Array.isArray(shot.focus[0]) ? shot.focus : [shot.focus])(k).sub(eye).dot(toward.clone().normalize()) : toward.length();
    const side = new Vector3().crossVectors(toward, up).normalize();
    if (yaw) toward.applyAxisAngle(up, degToRad(-yaw));
    if (pitch) toward.applyAxisAngle(side, degToRad(pitch));
    return { index, eye, look: toward.add(eye), mm, focus: Math.max(focus, .001), f: between(shot.f ?? Infinity, k), roll: between(shot.roll ?? 0, k), keep: shot.keep };
  }
  // The shutter closes at a cut, or a frame that spans one would show both pictures.
  const hold = (time, start) => Math.min(time, (ends.find(end => end - start > 1e-4) ?? Infinity) - 1e-6);
  return { shots, ends, length, direct, hold };
}

// Lens lengths are for full frame. The picture diagonal stays 43.3 mm at every aspect, as when a camera is turned on its side.
export function aim(camera, pose) {
  const { eye, look, mm, roll = 0, keep } = pose;
  let half = 43.27 / (2 * mm * Math.hypot(1, camera.aspect));
  if (keep) { // widen until a sphere of this radius fits, or [half width, half height] for something tall or flat
    const [wide, tall] = [keep].flat().map(r => Math.tan(Math.asin(Math.min(r / eye.distanceTo(look), .95))));
    half = Math.max(half, tall ?? wide, wide / camera.aspect);
  }
  camera.fov = radToDeg(2 * Math.atan(half));
  camera.position.copy(eye);
  camera.up.copy(up);
  camera.lookAt(look);
  if (roll) camera.rotateZ(degToRad(roll));
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

// Walks through the whole film and reports what would look wrong. Returns [] when it finds nothing.
export function review(film, { subject, ground = 0, solids = [], aspect = 16 / 9, fps = 30, near = .01 }) {
  const camera = new PerspectiveCamera(50, aspect, near, 1e4), notes = [], seen = new Set();
  const note = (index, time, text) => {
    if (!seen.has(index + text)) notes.push(`shot ${index + 1} at ${time.toFixed(2)}s: ${text}`);
    seen.add(index + text);
  };
  const centre = subject.getCenter(new Vector3()), size = subject.getSize(new Vector3()).length();
  const facing = new Vector3();
  let old, edge;
  for (let frame = 0; frame < Math.round(film.length * fps); frame++) {
    const time = frame / fps, pose = film.direct(time), shot = film.shots[pose.index];
    aim(camera, pose);
    camera.getWorldDirection(facing);
    const now = { index: pose.index, facing: facing.clone(), view: centre.clone().sub(pose.eye), scale: size / pose.eye.distanceTo(centre) / Math.tan(degToRad(camera.fov / 2)) };
    if (pose.eye.y < ground + near * 2) note(pose.index, time, 'the camera is below or touching the ground');
    if (solids.some(box => box.containsPoint(pose.eye))) note(pose.index, time, 'the camera is inside an object');
    const whipping = [shot.whipIn && time - (film.ends[pose.index] - shot.seconds) < WHIP, shot.whipOut && film.ends[pose.index] - time < WHIP].some(Boolean);
    const seenBox = new Box3();
    for (let i = 0; i < 8; i++) {
      const corner = new Vector3(i & 1 ? subject.max.x : subject.min.x, i & 2 ? subject.max.y : subject.min.y, i & 4 ? subject.max.z : subject.min.z);
      if (corner.clone().applyMatrix4(camera.matrixWorldInverse).z < -near) seenBox.expandByPoint(corner.project(camera));
    }
    const missing = seenBox.isEmpty() || seenBox.max.x < -1 || seenBox.min.x > 1 || seenBox.max.y < -1 || seenBox.min.y > 1;
    if (missing && !whipping) note(pose.index, time, 'the subject is out of the picture');
    if (old?.index === now.index) {
      const turn = radToDeg(old.facing.angleTo(facing));
      if (turn > 4 && !whipping) note(pose.index, time, `the view turns ${turn.toFixed(0)} degrees in one frame`);
    } else if (old && !film.shots[now.index].whipIn) {
      const angle = radToDeg(edge.view.angleTo(now.view)), scale = Math.max(edge.scale / now.scale, now.scale / edge.scale);
      if (angle < 25 && scale < 1.5) note(now.index, time, `the cut changes the view by only ${angle.toFixed(0)} degrees and ${scale.toFixed(1)}x in size, so it reads as a jump`);
    }
    old = edge = now;
  }
  return notes;
}
