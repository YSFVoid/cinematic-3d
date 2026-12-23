# Read a reference and verify the export

Use the [local MCP tools](mcp.md) for a quick look at project media. For a full study, a saved contact sheet or a PNG sequence, run [inspect_film.py](../scripts/inspect_film.py). It needs Python 3.12+, NumPy, Pillow 10.1+, FFmpeg and FFprobe. The commands below assume the scripts directory is current. Use absolute paths from another folder.

Install the Python packages in your active virtual environment with `python -m pip install "numpy>=2,<3" "Pillow>=10.1,<14"`. Check that `ffmpeg -version` and `ffprobe -version` work in the same terminal. With uv you can also run a check from the folder containing the extracted skill without changing your Python environment.

```powershell
uv run --python 3.12 --with 'numpy>=2,<3' --with 'Pillow>=10.1,<14' python './cinematic-3d/scripts/inspect_film.py' check './shots/reel.mp4' './review-reel' --expect 1080x1920@30x720 --cuts 24,75,165,255,315,405,480,555,600 --require-audio --bt709
```

## Study the whole clip

```powershell
python inspect_film.py study reference.mp4 reference-review
```

Open `sheet.jpg`. Each row samples one detected shot. In `analysis.json`, `luma_5_50_95` gives shadow, midtone and highlight levels on a 0–1 display scale. Positive warmth means more red than blue. `light_jumps` marks abrupt changes that preserve much of the composition.

The motion estimates describe the image. A leftward slide can come from a camera moving right. Growth alone cannot distinguish a zoom from a dolly. Treat agreement below about 0.5 as uncertain. The estimator masks some stationary detail, so inspect captions and overlays separately.

For each useful shot, record the time range, subject size, horizon, contact points, light direction and foreground motion. Separate observations from inferred lenses and rendering methods. Sample densely near cuts, flashes and changes of direction. See the [three studies](studies.md) for examples.

## Check the edit against its plan

```powershell
python inspect_film.py check frames-01 review-frames --fps 30 --expect 1080x1920@30x390
python inspect_film.py check reel.mp4 review-reel --expect 1080x1920@30x720 --cuts 24,75,165,255,315,405,480,555,600 --require-audio --bt709
```

Use a fresh output directory. For a PNG sequence, name the first file `frame-000000.png`. Replace the example counts and cuts with the actual shot list. `--cuts` takes the first frame of each new shot, starting after zero. The sheet adds a row for the frames on either side of each planned cut. The JSON reports both lists. Review extra and missed cuts individually. A cut within an insert can hide a missed camera change in the totals.

A check fails on a wrong requested size, rate or count, a broken sequence, a black picture, a flat rectangle that covers part of a single frame or a silent audio track. `--require-audio` also rejects an absent track. `--bt709` checks the matrix, primaries and transfer tags. It cannot determine whether the pixels were converted correctly. A decode error can stop the command before the report exists. Warnings cover repeats, frozen motion, flashes, clipped highlights, unexpected cuts and audio length. Inspect the named frames before deciding what to change. Use `--loop` only for a loop.

## Look beyond the measurements

Watch the complete inexpensive preview. At final size examine the first, middle and last frame of each shot, the fastest move and the frame immediately before each cut.

| Visible fault | Where to look |
| --- | --- |
| Two poses in one frame | Shutter interval across the cut, especially cuts timed to sound |
| A jump that looks like dropped frames | Compare the angles and subject size on either side |
| A floating object or detached wake | Lowest side view, then the closest contact |
| Sparkle or stepped blur | Fast edges, tiny lights and glossy surfaces |
| Clipped props or a visible backdrop edge | All four corners at the extremes of camera travel |
| A lost word or face | Moving lights, foreground objects, other titles and phone overlays |
| A white or black rectangle for one frame | A tile the graphics driver lost. [Render that frame again](cinematics.md) |
| A dark square around a glow | The single-sample live view and the exported frame at the same time |

After a fix, render the same moment again. Check the encoded file too. Listen through the cuts and tail, verify decoded duration and compare colour against the source.

## Compare matching poses

```powershell
python inspect_film.py compare reference.mp4 film.mp4 compare.jpg 9.5=6.0 12.9=10.1
```

Each pair gives reference seconds first and render seconds second. Choose times inside both clips. Compare perspective and framing before grading. A difference of 0.1 in the displayed midtones is often visible.
