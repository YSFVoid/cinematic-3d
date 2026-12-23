# /// script
# requires-python = ">=3.12"
# dependencies = ["mcp==1.30.0", "numpy>=2,<3", "Pillow>=10.1,<14"]
# ///
"""Project-local film review over stdio. Start with uv run --script cinematic_mcp.py --root PROJECT."""
import argparse
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
from typing import Annotated, Any

from mcp.server.fastmcp import FastMCP, Image
from mcp.types import ToolAnnotations
from pydantic import Field

sys.path.insert(0, str(Path(__file__).resolve().parent))
import inspect_film as film

server = FastMCP("cinematic_3d", instructions="Review local videos by project-relative path. Frame numbering starts at zero.")
read = ToolAnnotations(readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False)
root: Path
formats = (".mp4", ".mov", ".webm", ".mkv", ".gif")
Frame = Annotated[int, Field(strict=True, ge=0, le=10_000_000)]
Video = Annotated[str, Field(min_length=1, max_length=512, description="Project-relative video path, e.g. shots/edit.mp4")]


def local(video: str) -> Path:
    rel = Path(video)
    if rel.anchor or ':' in video or '..' in rel.parts or '\x00' in video:
        raise ValueError("Use a relative path inside the project without parent segments.")
    path = (root / rel).resolve()
    if not path.is_relative_to(root) or path.suffix.lower() not in formats or not path.is_file():
        raise ValueError("Choose an existing project MP4, MOV, WebM, MKV or GIF.")
    return path


def probe(path: Path) -> dict[str, Any]:
    try:
        info = film.describe(path, None)
    except (SystemExit, OSError, KeyError, ValueError) as error:
        raise ValueError("Cannot probe the clip. Check FFprobe and the file format.") from error
    if info["width"] * info["height"] > 4096 * 2304:
        raise ValueError("Use the inspector CLI for frames larger than 4096 × 2304 pixels.")
    return info


@server.tool(annotations=read)
def cinematic_status() -> dict[str, Any]:
    """Check local dependencies without opening Blender or launching a browser."""
    return {"version": "1.1.0", "python": sys.version.split()[0],
            "on_path": {name: bool(shutil.which(name)) for name in ("ffmpeg", "ffprobe", "node", "blender")},
            "formats": list(formats)}


@server.tool(annotations=read)
def cinematic_probe(video: Video) -> dict[str, Any]:
    """Read dimensions, average fps, codec, colour tags and audio metadata without decoding the timeline."""
    return probe(local(video))


@server.tool(annotations=read, structured_output=False)
def cinematic_frames(video: Video, indices: Annotated[list[Frame], Field(min_length=1, max_length=8)]) -> list[Image]:
    """Return JPEG previews in requested order. Pass both sides of a cut, e.g. [74, 75]."""
    path = local(video)
    info = probe(path)
    height = max(2, round(720 * min(1, info['height']/info['width'])))
    try:
        images = film.grab(path, None, indices, height)
    except (SystemExit, OSError) as error:
        raise ValueError("Cannot decode these frames. Check the indices and FFmpeg.") from error
    result = []
    for index in indices:
        data = io.BytesIO()
        images[index].save(data, format="JPEG", quality=90)
        result.append(Image(data=data.getvalue(), format="jpeg"))
    return result


@server.tool(annotations=read)
def cinematic_check(video: Video,
                    expect: Annotated[str | None, Field(pattern=r"^[1-9]\d{0,4}x[1-9]\d{0,4}@\d{1,3}(\.\d{1,6})?x[1-9]\d{0,6}$")] = None,
                    cuts: Annotated[list[Frame] | None, Field(max_length=80)] = None,
                    require_audio: bool = False, bt709: bool = False, loop: bool = False) -> dict[str, Any]:
    """Decode a short edit. Supply expect like 1080x1920@30x720 and increasing first frames of new shots (omit zero). Inspect warnings visually."""
    path = local(video)
    probe(path)
    if cuts and (cuts[0] == 0 or cuts != sorted(set(cuts))):
        raise ValueError("List unique cut frames in increasing order, excluding frame zero.")
    with TemporaryDirectory() as tmp:
        out = Path(tmp) / "review"
        cmd = [sys.executable, str(Path(film.__file__).resolve()), "check", str(path), str(out)]
        if expect: cmd.extend(["--expect", expect])
        if cuts: cmd.extend(["--cuts", ",".join(map(str, cuts))])
        for flag, enabled in [("--require-audio", require_audio), ("--bt709", bt709), ("--loop", loop)]:
            if enabled: cmd.append(flag)
        try:
            process = subprocess.run(cmd, stdin=subprocess.DEVNULL, capture_output=True, timeout=180,
                                     env={**os.environ, "CINEMATIC_LOCAL_MEDIA": "1"})
        except subprocess.TimeoutExpired as error:
            raise ValueError("Review exceeded 180 seconds. Run inspect_film.py directly for longer edits.") from error
        report = out / "analysis.json"
        if process.returncode not in (0, 1) or not report.exists():
            raise ValueError("Review could not finish. Run inspect_film.py check locally for diagnostics.")
        data = json.loads(report.read_text(encoding="utf-8"))
        data["shot_count"] = len(data.pop("shots"))
        data["passed"] = not data["failed"]
        return data


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, required=True)
    root = parser.parse_args().root.resolve(strict=True)
    if not root.is_dir() or root == Path(root.anchor):
        parser.error("Choose a project directory below the filesystem root.")
    os.environ["CINEMATIC_LOCAL_MEDIA"] = "1"
    server.run(transport="stdio")
