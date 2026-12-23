# Cameras, capture and delivery

## Time the action

Use the requested aspect, duration and frame rate. Write each shot as a frame range with a subject, start and end poses, lens, focus target and reason for the cut. For a [portrait reel](reels.md), include titles and the invitation in the first framing test. If the brand supplies a sting, mark its hits before animating the lights.

Camera distance controls perspective. Set it first, then choose the field of view. Keep a recognizable feature stable when cutting on motion. Sample curved paths by distance for steady travel. Offset chase cameras from the body and smooth heading jitter separately. Check banking, target flips, foreground collisions and clearance at the closest approach.

Expose the subject and camera over the same interval. The [starter](library.md) averages instants in a floating-point target with a lens offset and subpixel shift. Keep the offset on the camera until the draw. `film.hold` stops each exposure just before the next cut. Reset temporal history there. Without that helper, clamp sample times to the current shot.

Start with the fastest detail. A ten-spoke wheel at 100 km/h needed about 20 samples at 30 fps with a 180° shutter in one test. Nearby falling chips still showed steps at 24 samples and looked cleaner at 48. Compare two counts at the same pose. Increase samples only where the result justifies the cost.

## Give the renderer a frame clock

For N frames at F fps, evaluate indices 0 through N−1 at time `index / fps`. Fix random seeds, wait for fonts and textures, disable live input and stop the animation loop. Replay stateful simulations from a known state or bake them first. Seeking to an arbitrary pose must give the same result before using partial capture.

[The capture helper](../scripts/capture.mjs) loads a local page with `capture=1`. It calls `window.renderFrame({ index, seconds, fps, count, width, height })` and awaits the final HTML canvas. Expose that function only after initialization. A minimal scene without postprocessing can use this branch after its assets load.

```js
if (new URLSearchParams(location.search).get('capture') === '1') {
  renderer.setAnimationLoop(null);
  renderer.setPixelRatio(1);
  window.renderFrame = ({index, seconds, width, height}) => {
    if (renderer.domElement.width !== width || renderer.domElement.height !== height) {
      renderer.setSize(width, height, false);
    }
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    poseAt(seconds);
    renderer.render(scene, camera);
    return renderer.domElement;
  };
}
```

Resize the composer and all render targets too if present. Draw the final pass immediately before returning the canvas. Only canvas pixels survive capture. Composite DOM titles separately or draw them into the output. Use an opaque background for a conventional MP4. Check cross-origin assets for canvas readback.

For video textures, pause playback and seek to the middle of the source frame. Await `seeked` when the time changes and set `needsUpdate` before rendering. Seek once per output frame. For transparency, test VP9 WebM in the capture browser. Check codec support with `canPlayType` and verify the decoded image. In live playback, let the video run and correct drift only when visible. A 0.2 second threshold worked for animated signs.

## Capture a sequence

Run these commands from a built project with Playwright and Chromium installed. Set `$skill` to the skill folder if you installed it elsewhere. Serve only the scene directory on loopback in a separate terminal.

```powershell
python -m http.server 5173 --bind 127.0.0.1
```

```powershell
$skill = '../cinematic-3d', "$HOME/.claude/skills/cinematic-3d", "$HOME/.codex/skills/cinematic-3d", "$HOME/.agents/skills/cinematic-3d" |
  Where-Object { Test-Path "$_/SKILL.md" } | Select-Object -First 1 | Resolve-Path
$tool = Join-Path $skill 'scripts/capture.mjs'
$url = 'http://127.0.0.1:5173/scene.html?samples=32'
node $tool $url - 1080 1920 30 390 --probe
node $tool $url frames-01 1080 1920 30 390
```

The example covers the starter's 13 seconds. Confirm the actual GPU in the log. A software renderer can make a long job impractical. The probe estimates time and PNG space. The full run reserves 2 GB of free disk. During a long render, serve an unchanged build. Keep the frames out of the system Temp folder. A cleanup during one render deleted the first frames there. Measure two captures side by side on a few frames before splitting a long job. On one Intel GPU a second capture took hardly any extra time, but both need disk space at once.

After interruption, repeat the full command with `--resume`. The helper checks the settings and compares the last saved frame. If they differ, use a new directory. For a correction, match the size, rate and total count and use an inclusive range of existing frames. Choose the boundaries from the shot list.

```powershell
node $tool 'http://127.0.0.1:5173/scene.html?samples=48' frames-01 1080 1920 30 390 --redo=120-179
```

This replaces those frames. Preserve the old sequence if the user needs it. Stop the temporary server when finished.

A graphics driver can lose a tile and leave a flat white or black rectangle in one frame. On an Intel UHD this hit 4 of about 1,100 frames in two films, and nobody saw it in the contact sheets. Run `inspect_film.py check` on the PNG folder before deleting it, then redo the frames it names. It misses rectangles smaller than a twentieth of the long side. If the PNGs are gone, render the frame again and overlay it on the finished film with `overlay=format=yuv420:shortest=1:enable='eq(n,270)'`. Write to a new name and copy the sound.

## Encode and verify

Review the full preview and [check the frames](review.md) first. For full-range RGB PNGs intended for standard SDR delivery, convert to a limited-range BT.709 matrix and set all three tags. Use even dimensions and the capture rate. In a loop or a background script add `-nostdin`, or FFmpeg may wait for the keyboard. Set the tags with `setparams` inside the filter. With FFmpeg 9 and PNG input, the output options `-color_primaries` and `-color_trc` left both tags unknown. Here the optional soundtrack is already mixed and faded to 13 seconds.

```powershell
ffmpeg -n -framerate 30 -i 'frames-01/frame-%06d.png' -i mix.wav -map 0:v -map 1:a -t 13 -vf 'scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709' -c:v libx264 -crf 16 -c:a aac -ac 2 -ar 48000 -b:a 256k -movflags +faststart film.mp4
ffprobe -v error -count_frames -show_entries stream=codec_name,width,height,avg_frame_rate,nb_read_frames,duration,pix_fmt,color_space,color_transfer,color_primaries,channels,sample_rate -of json film.mp4
ffmpeg -v error -xerror -i film.mp4 -f null -
python "$skill/scripts/inspect_film.py" check film.mp4 review-film --expect 1080x1920@30x390 --bt709 --require-audio
```

For a silent film omit the audio input, its mapping, audio options and `--require-audio`. Verify the actual export. Tags describe the signal. Changing them cannot fix a mistaken conversion. If a correctly converted H.264 file only lacks tags, write a fresh copy with `-c copy -bsf:v h264_metadata=colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1` and check again.

For loops, compare a diagnostic frame at N/F to frame zero. Check velocity, exposure and effects across the join. Omit the duplicate endpoint, then compare the last-to-first step with its neighbours. When objects are recycled, such as arches in an endless tunnel, take their colour and phase from position or a running number. A phase taken from the slot jumps each time the slots shift.

## Preserve transparency in a stream overlay

The starter's film pass produces an opaque image. For transparent output, clear to zero alpha and accumulate coverage separately from the sample count. Keep colour premultiplied while filtering. Convert to the alpha convention of the encoder once. Test the halo of an isolated lamp on black, white and gameplay backgrounds.

For a silent 30 fps VP9 overlay from straight-alpha PNGs, try the following settings.

```powershell
ffmpeg -n -framerate 30 -i 'frames-01/frame-%06d.png' -vf 'scale=out_color_matrix=bt709:out_range=tv,format=yuva420p' -c:v libvpx-vp9 -crf 20 -b:v 0 -auto-alt-ref 0 -an overlay.webm
ffmpeg -n -c:v libvpx-vp9 -i overlay.webm -vf alphaextract -frames:v 1 alpha.png
```

Check the decoded alpha throughout the animation. Keep the camera opening clear and check for clipped edges. Glow planes, sparkles and overshoot can touch the border for a few frames only, so scan the whole length at two samples before the long render. A stinger must cover the entire picture at the scene switch. An alert can intentionally start or end empty. Review those frames against the cue sheet. The RGB inspector cannot certify transparency.
