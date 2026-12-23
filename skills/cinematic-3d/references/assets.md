# Find and inspect assets

Start with the user's files. Check the model variant, level of detail and permitted use before building a shot around a download. Record the source page, author, licence and modifications in the delivery. If attribution is missing from a mirror, find the original listing.

## Search

Run [assets.py](../scripts/assets.py) with Python. These examples assume the scripts directory is current. Point the destination at a fresh project asset folder.

```powershell
python assets.py find "wrist watch" --type models
python assets.py find studio --type hdris
python assets.py get studio_small_03 assets --res 1k
```

Model search lists Sketchfab and Poly Haven results. Check Sketchfab listings directly for the author and licence. Leave sign-in and downloads that require an account to the user.

The download command handles Poly Haven assets. It checks the published checksum, skips matching files and records credits in `CREDITS.md`. A mismatched local file can be replaced. Keep edited copies elsewhere. Start at 1k and raise resolution for textures that fill the closest shot.

Check NonCommercial, NoDerivatives and ShareAlike terms against the intended use and distribution. A mesh licence alone does not establish permission to use a product's branding in an advertisement. Flag unresolved usage questions before release.

## Inspect the actual import

Use a separate Blender process and a new output folder. Substitute the installed executable if Blender is outside PATH. [Blender](blender.md) covers detached input for automated launches.

```powershell
blender -b --factory-startup --disable-autoexec --python-exit-code 1 --python inspect_model.py -- model.glb review-model
```

[inspect_model.py](../scripts/inspect_model.py) accepts GLB, glTF, FBX, OBJ, STL, PLY, USD variants and Blender files. Open `sheet.png` for front, back, left, right, top and three-quarter views. Confirm direction, proportions and missing parts. Read `report.json` before deciding what to repair.

| Field | Decision |
| --- | --- |
| `size_m`, `lowest_point` | Check the units and place the real contact point. |
| `triangles` | Reduce hidden detail before touching glossy panels. |
| `round_about`, `pivot_off_centre` | Check wheel, gear and dial pivots by spinning the node. Round lids can trigger the same heuristic. |
| `materials`, `images` | Preserve names used by the scene and restore missing textures. |
| `open_edges` | Leaves and body panels may be open. A solid refractive volume needs a closed surface. |
| `warnings` | Inspect the named objects in the closest intended view. |
