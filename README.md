# Cinematic 3D

[![777 Apostada: a slot machine spins, stops on 7 7 7 and the cat logo lights up over falling chips](assets/777-apostada.webp)](https://github.com/YSFVoid/cinematic-3d/releases/latest/download/777-Apostada.mp4)

An agent built this 25-second film with the skill in this repository. The slot machine, the roulette wheel and the chips are Three.js code. The logo is cut from the brand's SVG. **[Download the film with sound](https://github.com/YSFVoid/cinematic-3d/releases/latest/download/777-Apostada.mp4)** (1080p, 33 MB).

The [skill](skills/cinematic-3d/SKILL.md) teaches a coding agent to build a Three.js scene, plan its shots, render it frame by frame and check the finished video. The same scene can stay live in the browser with orbit controls.

## Install

With Node.js and Git, run this in your project and choose your agent when asked.

```sh
npx skills add YSFVoid/cinematic-3d
```

Without Git, install from the latest ZIP.

```sh
npx skills add https://github.com/YSFVoid/cinematic-3d/releases/latest/download/cinematic-3d.zip
```

You can also download the ZIP from [Releases](https://github.com/YSFVoid/cinematic-3d/releases) and extract the `cinematic-3d` folder into `~/.claude/skills` for Claude Code or `~/.codex/skills` for Codex.

Then give the agent a brief.

> Use cinematic-3d to make a 12-second portrait film of my watch. Start on the crown, cut to the movement and end on the dial. Show me a quick preview before the full render.

## What is inside

| Part | Use |
| --- | --- |
| [Starter project](skills/cinematic-3d/references/library.md) | A working scene with studio lights, metals, paint, glass, gears, camera moves and motion blur |
| [Capture helper](skills/cinematic-3d/references/cinematics.md) | Renders exact frames from the browser, resumes after an interruption and redoes a chosen range |
| [Film inspector](skills/cinematic-3d/references/review.md) | Finds cuts, repeated or black frames, lost render tiles, loop jumps, wrong colour tags and silent audio |
| [MCP server](skills/cinematic-3d/references/mcp.md) | Gives an agent four read-only tools to probe, check and look at videos inside one project |
| [Model tools](skills/cinematic-3d/references/assets.md) | Search Poly Haven and Sketchfab, keep the credits and inspect a model in Blender |
| Guides | [Scene craft](skills/cinematic-3d/references/scene-craft.md), [reels](skills/cinematic-3d/references/reels.md), [live scenes](skills/cinematic-3d/references/interactive.md), [stream overlays](skills/cinematic-3d/references/cinematics.md#preserve-transparency-in-a-stream-overlay) and [Blender](skills/cinematic-3d/references/blender.md) |

## Requirements

- Node.js and Chromium for scenes and rendering. The starter pins Three.js 0.187.0 and installs Playwright.
- FFmpeg and FFprobe for encoding and review.
- Python 3.12 or later with NumPy and Pillow for the inspector. [uv](https://docs.astral.sh/uv/) runs the MCP server and installs what it needs.
- Blender only for preparing or inspecting models.

Everything was tested on Windows 10 with an Intel UHD GPU, and the commands in the guides use PowerShell. macOS, Linux, Firefox and Safari are untested. A long film takes time on a small GPU, so run the capture helper with `--probe` first to see the estimate.

## Development

```sh
python skills/cinematic-3d/scripts/test_inspect_film.py
uv run --script skills/cinematic-3d/scripts/test_mcp.py
python dev/package.py 1.1.0
```

To test the starter, copy it to a new folder and follow the [setup commands](skills/cinematic-3d/references/library.md). The packager writes the ZIP and checksums to `dist` and refuses to overwrite a version.

The code and guides use the [MIT license](LICENSE). The 777 Apostada name, logo and film belong to their owner and are not covered by it.
