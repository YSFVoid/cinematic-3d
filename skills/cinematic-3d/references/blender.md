# Blender and live scene access

Use Blender to inspect geometry, separate moving parts, repair pivots and bake lighting. Keep an existing Blender film in its native scene and timeline. For web delivery, check the exported model in the actual Three.js scene.

## Choose a connection

Blender Lab's `blender_mcp` uses an add-on inside Blender and a separate `blender-mcp` process. Other servers with similar names expose different tools. Inspect the connected tools first. The [film review server](mcp.md) works independently.

For an interactive edit, confirm the add-on is running on loopback. The tested setup used localhost port 9876 with Blender online access enabled. Keep the port local. Read `get_blendfile_summary_path_info` and `get_objects_summary` before changing the scene. Protect unsaved work. Opening another file, clearing the scene or loading factory settings can discard it.

Use dedicated tools when available. For repeatable custom operations, save a project script and send the reviewed code through `execute_blender_code`. It runs with the user's permissions. Check mode, selection, active object and shared mesh users. A script that rebuilds its own objects must remove the old objects and their meshes first. Otherwise Blender exports `body.001` and the scene no longer finds `body`. Reacquire references after joins and splits, then update the dependency graph before measuring.

A timer callback may lack a window. If an edit-mode operator reports a missing active object, first verify the selection. When an appropriate window exists, use `bpy.context.temp_override(window=bpy.context.window_manager.windows[0])` around the operator.

## Run batch work separately

On one Windows setup with Blender MCP 1.0.3, the CLI helpers stalled when Blender inherited the server's input pipe. Launch a separate process with closed stdin. This example runs the [model inspector](assets.md) from the scripts directory.

```python
import subprocess
subprocess.run([
    "blender", "-b", "--factory-startup", "--disable-autoexec",
    "--python-exit-code", "1", "--python", "inspect_model.py",
    "--", "model.glb", "review-model"
], stdin=subprocess.DEVNULL, check=True)
```

Check the output paths in any preparation script before running it. Keep the source file unchanged and verify the exported names, scale and materials after compression.

## Prepare a vehicle

1. Compare front, rear, side and top against the intended variant. Scale the model to its published length.
2. Find the axle direction from the narrowest spread of tyre vertices. Straighten any steering pose and align the two hubs of each axle at the same height and longitudinal station.
3. Centre each wheel pivot on its hub. Keep calipers separate. Set the lowest tyre point at height zero and bake contact occlusion onto a plane.
4. Preserve curved paint panels and thin lips. Reduce hidden parts first. Assign separate material names to headlights, running lights and tail lamps.
5. Export GLB. For a compatible Meshopt pipeline, try `gltfpack -i car.glb -o compressed.glb -cc -kn -km -vp 15 -vn 12`. Verify the decoder, wheel names and normal precision under moving highlights.

## Bake roadside vegetation

Render each plant orthographically with transparent film and soft overhead light. Pack an atlas and extend leaf colours under transparent pixels to avoid dark mip edges. Rotate the cards about their vertical axis toward the camera. Use geometry for close or overhead views that expose their flatness.
