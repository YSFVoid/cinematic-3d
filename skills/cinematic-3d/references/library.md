# Start a Three.js project

Copy the [starter](../starter/) into a new folder. Its lockfile pins Three.js 0.187.0, esbuild and Playwright. Install Chromium if the matching build is missing. The commands below use PowerShell. They look for an extracted `cinematic-3d` folder here first, then in the usual skill folders of Claude Code, Codex and other agents. Set `$skill` yourself if it is elsewhere.

```powershell
$skill = './cinematic-3d', "$HOME/.claude/skills/cinematic-3d", "$HOME/.codex/skills/cinematic-3d", "$HOME/.agents/skills/cinematic-3d" |
  Where-Object { Test-Path "$_/SKILL.md" } | Select-Object -First 1 | Resolve-Path
Copy-Item -Recurse "$skill/starter" my-scene
Set-Location my-scene
npm.cmd ci
npx.cmd playwright install chromium
npm.cmd run build
npm.cmd run check
```

The bundle opens directly as `scene.html`. Edit the source, then build again. The check runs camera and shape tests, reviews the shot list in both orientations, exercises controls and times the live view. Adjust its fixture-specific selectors when changing the controls. Use [Cameras and export](cinematics.md) to render a film.

## Replace the gyroscope

[scene.js](../starter/scene.js) exports `title`, `film`, `views`, `METRES`, `FLOOR`, `STAGE` and `makeSubject()`. Set `METRES` to metres per scene unit so the aperture has the right physical scale. Each named live view defines `eye`, `look`, `mm`, `f`, `keep`, `near` and `far`.

Return `{ group, box, update }` from `makeSubject()`. The group holds the model. The box bounds the subject for camera review. In `update(seconds, view, clock)`, set the pose from time and return `{ floor, light }` for floor visibility and studio rotation in degrees. Film mode passes an undefined view. Reserve the local wall clock for live behaviour. If `scene.js` imports a GLB, HDR or picture, move `film` and `box` to a `shots.js` without asset imports, re-export `film` and point [check.mjs](../starter/check.mjs) at the new file with the view names written out. The check runs in Node, which cannot load assets that only the bundler understands. For a travelling subject, update the light target, shadow volume and backdrop together in [main.js](../starter/main.js).

## Plan the camera

[lib/camera.js](../starter/lib/camera.js) evaluates a sequence at absolute time. A minimal shot list inside the project looks like this.

```js
import { sequence, path, orbit } from './lib/camera.js';
export const film = sequence([
  { seconds: 2.5, move: path([[1.2, .4, 2], [.3, .4, 1.8]], [[0, .3, 0]]), mm: 85, f: 8, focus: [[.4, .3, .3], [0, .3, 0]] },
  { seconds: 3, move: orbit({ at: [0, .5, 0], radius: [4, 3], height: .4, from: -50, to: 10 }), mm: 50, f: 11, keep: 1 },
]);
```

| Move | Use |
| --- | --- |
| `path(eyes, looks)` | Follow a dolly or crane path at even speed across unevenly spaced points. |
| `orbit({ at, radius, height, from, to })` | Turn in degrees around a target. Use start and end values for a changing radius or height. |
| `track(subject, offsets, looks)` | Follow `subject(seconds)`, which returns a position vector and a heading in radians about Y. |
| `dollyZoom({ at, from, to, mm })` | Change focal length as the camera moves. A large `keep` may override the framing. |

The lens uses full-frame millimetres. Set `focus` to a point or a path for a focus pull. For small mechanisms try f/11 to f/22. Use `keep` as a radius or `[halfWidth, halfHeight]`. Check the actual screen bounds after a roll or an off-centre move.

Choose `linear` for continuous travel. Use `soft`, `settle` or `launch` when the subject changes speed. A restrained `shake` or `roll` can sell movement. Pair `whipOut` with `whipIn` at a cut and keep enough scenery in view to prevent an empty frame.

`review(film, { subject, solids })` checks the camera against a fixed box and ground plane. Use `ground: -Infinity` in space. For a moving subject, project its current bounds at each sample before trusting a missing-subject warning. Inspect similar-view warnings at the actual cut. `film.hold(time, start)` keeps a shutter sample inside the shot.

## Light, materials and parts

[lib/studio.js](../starter/lib/studio.js) offers Black, White and Dusk environments. Place a strip where it will reflect along an edge. Use black flags for separation on bright surfaces. `turn(degrees)` rotates the environment. `makeFloor` adds a blurred reflection, contact shadow and backdrop fade. Size `STAGE.reach` around the subject and set `centre` accordingly. A wider `STAGE.soft` spreads the shadow source over exposure samples. Try 38 degrees for a small mechanism.

[lib/materials.js](../starter/lib/materials.js) uses object coordinates. Choose `size` in scene units. On a metal assembly, try `depth.value = .7` to darken reflections in occluded gaps. Check the result under moving light.

| Surface | Control |
| --- | --- |
| `brushed(metal, { about })` or `brushed(metal, { along })` | Use an axis for circular grooves or a direction for straight brushing. |
| `polished(metal)` | Choose steel, titanium, gold, rose, brass, copper or black. |
| `paint(color, { flake })` | Set `flake` to zero for a solid finish. |
| `carbon()`, `rubber()`, `fabric(color)` | Judge weave and roughness at the closest view. |
| `glass({ shine })` | Lower shine for a coated surface. `glass({ refract: true, thickness })` needs another render. |
| `pattern(material, uniforms, glsl)` | Adjust the surface normal, roughness or diffuse colour. Check shader chunks before upgrading Three.js. |

[lib/shapes.js](../starter/lib/shapes.js) builds a bevelled `plate(loops, low, high, bevel)` with separate faces and edges. Use `circle` for holes, `gear` for teeth and `windows` for spokes. Tooth zero lies on +X. Combine `disc` and `bar` with `join` and `cut`, then extract loops with `outline`. Use `turned(points)` for a lathe profile or `sweep(path)` for a strap.

[lib/film.js](../starter/lib/film.js) combines shutter, lens and subpixel samples. The finishing looks are Clean, Commercial, Rain and Noir. Start with 32 to 40 samples for gentle motion. Inspect highlights and lettering before increasing the count. Live pause refines the still over several draws.
