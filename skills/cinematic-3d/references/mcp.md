# Project video review over MCP

Use the bundled server for local footage and exports. It reads project videos and returns metadata, JPEG previews and checks. It writes temporary review files outside the project and removes them on completion. It cannot edit a scene, run a caller's command or publish a film. Use the [Blender connection](blender.md) for live scene work.

## Start or register the server

Use a trusted project folder. Install uv and put FFmpeg and FFprobe on PATH. The first launch may download Python and dependencies. The [server script](../scripts/cinematic_mcp.py) declares them inline.

In the MCP client, register a local stdio server named `cinematic-3d`. Use the absolute path to uv as the command. Pass `run`, `--script`, the absolute server script path, `--root` and the absolute project directory as five separate arguments. Preserve spaces inside paths. Restrict registration to the intended project. The skill metadata identifies the server but cannot register it for a new installation.

In PowerShell, open the media project. The commands below look for an extracted `cinematic-3d` folder here first, then in the usual skill folders of Claude Code, Codex and other agents. If you keep the skill elsewhere, set `$skill` to its absolute path.

```powershell
$skill = './cinematic-3d', "$HOME/.claude/skills/cinematic-3d", "$HOME/.codex/skills/cinematic-3d", "$HOME/.agents/skills/cinematic-3d" |
  Where-Object { Test-Path "$_/SKILL.md" } | Select-Object -First 1 | Resolve-Path
uv run --script "$skill/scripts/test_mcp.py"
```

The test client generates a one-second movie with FFmpeg's `libx264` encoder, discovers the tools, requests frames and tests invalid inputs. The equivalent server launch below waits for a stdio client. For normal use let the editor run it.

```powershell
uv run --script "$skill/scripts/cinematic_mcp.py" --root "$PWD"
```

## Check a film

| Tool | Inputs | Result |
| --- | --- | --- |
| `cinematic_status` | None | Python and server versions, supported formats and programs on PATH. Blender can be installed elsewhere. |
| `cinematic_probe` | `video` | Size, average fps, codec, colour tags and audio stream metadata. |
| `cinematic_check` | `video`, optionally `expect`, `cuts`, `bt709`, `require_audio`, `loop` | Decoded count, detected and planned cut frames, failures and warnings. |
| `cinematic_frames` | `video` and one to eight zero-based `indices` | JPEG previews in request order, up to 720 pixels on the long edge. |

Supply a project-relative path to a local MP4, MOV, WebM, MKV or GIF. Absolute paths, URLs, parent segments and resolved paths outside the root are rejected. Use a trusted local directory containing the media you intend to review.

For example, check a 24-second reel with the following arguments.

```json
{
  "video": "shots/reel.mp4",
  "expect": "1080x1920@30x720",
  "cuts": [24, 75, 165, 255, 315, 405, 480, 555, 600],
  "require_audio": true,
  "bt709": true
}
```

A passing result can still have warnings. For a missed cut at 405 and an unexpected change at 493, request `[404, 405, 492, 493]`. Confirm both transitions against the timeline. Use the full-size film for focus and fine text.

The server limits a check to 80 planned cuts, 180 seconds of processing and 4096 × 2304 pixels per frame by area. Use the [CLI](review.md) for long footage, PNG folders, saved sheets and motion studies. If the client cannot see newly registered tools, refresh its session. The CLI remains available independently.
