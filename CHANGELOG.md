# Changelog

## 1.1.0 (23 Dec 2026)

First public release.

- The film inspector and `cinematic_check` now fail a film when a flat rectangle covers part of a single frame. Graphics drivers can lose a tile this way. The check found four such frames in two finished films and raised no false alarm in 15 other videos.
- Added lessons from a transparent stream overlay pack: where to keep frames, how to run two captures, FFmpeg in scripts, and gold beside black surfaces.
- The starter's check tries a reset up to three times, because one spoiled pixel used to fail it.
- The PowerShell examples find the skill in the folders of Claude Code, Codex and other agents.
- Added the MIT license.

## 1.0.1 (23 Dec 2026, not published)

- Fixed the encode command. It left the colour primaries and transfer tags unknown.
- Added guides for pouring liquids, mirrored glass, small tiles, GLB imports in Node and rebuilding objects in Blender. They come from a test film made with the packaged skill.

## 1.0.0 (23 Dec 2026, not published)

- First package with the starter project, capture helper, film inspector, model tools and the review server.
