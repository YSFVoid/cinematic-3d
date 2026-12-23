"""Report what is inside a model and render it from six sides, without touching the original.

blender -b --factory-startup --python inspect_model.py -- MODEL NEW_FOLDER   (add < /dev/null when a tool runs it)
Reads .glb .gltf .fbx .obj .stl .ply .usd* and .blend. Writes report.json and sheet.png.
"""
import json, math, sys
from pathlib import Path
import bmesh, bpy
import numpy as np
from mathutils import Matrix, Vector

LOADERS = {
    '.glb': bpy.ops.import_scene.gltf, '.gltf': bpy.ops.import_scene.gltf, '.fbx': bpy.ops.import_scene.fbx,
    '.obj': bpy.ops.wm.obj_import, '.stl': bpy.ops.wm.stl_import, '.ply': bpy.ops.wm.ply_import,
    '.usd': bpy.ops.wm.usd_import, '.usdc': bpy.ops.wm.usd_import, '.usda': bpy.ops.wm.usd_import, '.usdz': bpy.ops.wm.usd_import,
}


def load(path):
    if path.suffix.lower() == '.blend':
        # Scripts inside a downloaded file must not run.
        bpy.ops.wm.open_mainfile(filepath=str(path), load_ui=False, use_scripts=False)
        return
    if path.suffix.lower() not in LOADERS: raise SystemExit('Unsupported format: ' + path.suffix)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    LOADERS[path.suffix.lower()](filepath=str(path))


def roundness(points):
    """A wheel, gear or dial fills its bounding circle in two axes and is thinner in the third."""
    size = np.ptp(points, axis=0)
    axis = int(size.argmin())
    a, b = [i for i in range(3) if i != axis]
    if size[a] <= 0 or abs(size[a] - size[b]) > .04 * size[a] or size[axis] > .8 * size[a]: return None
    flat = points[:, [a, b]] - (points[:, [a, b]].max(0) + points[:, [a, b]].min(0)) / 2
    angle, far = np.arctan2(flat[:, 1], flat[:, 0]), np.hypot(*flat.T)
    rim = [far[(angle >= t) & (angle < t + math.pi / 6)].max(initial=0) for t in np.arange(-math.pi, math.pi - .01, math.pi / 6)]
    return 'XYZ'[axis] if min(rim) > .92 * size[a] / 2 else None


def inspect(path):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    objects, warnings, clouds = [], [], []
    for o in bpy.context.scene.objects:
        if o.type != 'MESH' or o.hide_render: continue
        shape = o.evaluated_get(depsgraph)
        mesh = shape.to_mesh()
        if not mesh.vertices:
            warnings.append(f'{o.name}: no vertices')
            continue
        points = np.empty(len(mesh.vertices) * 3)
        mesh.vertices.foreach_get('co', points)
        world = np.array(o.matrix_world)
        points = points.reshape(-1, 3) @ world[:3, :3].T + world[:3, 3]
        clouds.append(points)
        mesh.calc_loop_triangles()
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)  # exporters split vertices at every hard edge
        holes = sum(e.is_boundary for e in bm.edges)
        bm.free()
        centre, size = (points.max(0) + points.min(0)) / 2, np.ptp(points, axis=0)
        axis = roundness(points)
        chain = [o]
        while chain[-1].parent: chain.append(chain[-1].parent)
        item = {
            'name': o.name, 'parents': [p.name for p in chain[1:]], 'triangles': len(mesh.loop_triangles),
            'size': size.round(4).tolist(), 'centre': centre.round(4).tolist(), 'pivot': [round(v, 4) for v in o.matrix_world.translation],
            'materials': [s.material.name if s.material else None for s in o.material_slots],
            'uv': bool(mesh.uv_layers), 'open_edges': holes, 'animated': bool(o.animation_data and o.animation_data.action),
        }
        if axis:
            item['round_about'] = axis
            # The node to spin may be the mesh itself or any parent.
            item['pivot_off_centre'] = round(min(float(np.linalg.norm(np.array(p.matrix_world.translation) - centre)) for p in chain), 4)
            if item['pivot_off_centre'] > .02 * size.max():
                warnings.append(f"{' < '.join(p.name for p in chain[:3])}: round about {axis}, but the nearest pivot is {item['pivot_off_centre']} m from its centre. Move the pivot before spinning it")
        if o.matrix_world.determinant() < 0: warnings.append(f'{o.name}: mirrored by a negative scale, check its normals')
        objects.append(item)
        shape.to_mesh_clear()
    if not objects: raise SystemExit('No visible meshes in ' + path.name)

    points = np.concatenate(clouds)
    low, high = points.min(0), points.max(0)
    images = []
    for image in bpy.data.images:
        if image.source not in {'FILE', 'TILED'}: continue
        images.append({'name': image.name, 'size': list(image.size), 'colour_space': image.colorspace_settings.name})
        if not image.size[0]: warnings.append(f'{image.name}: texture is missing')
    total = sum(o['triangles'] for o in objects)
    unlit = {m for o in objects for m in o['materials']}
    if None in unlit or any(not o['materials'] for o in objects): warnings.append('Some meshes have no material')
    textured = {s.material for o in bpy.context.scene.objects if o.type == 'MESH' for s in o.material_slots
                if s.material and s.material.node_tree and any(n.type == 'TEX_IMAGE' for n in s.material.node_tree.nodes)}
    for o in objects:
        if not o['uv'] and any(m.name in o['materials'] for m in textured): warnings.append(f"{o['name']}: textured but has no UVs")
    if total > 1_500_000: warnings.append(f'{total:,} triangles is heavy for a browser on integrated graphics')
    if (high - low).max() > 500 or (high - low).max() < .01: warnings.append(f'Largest side is {(high - low).max():.4g} m, so the units are probably wrong')
    return {
        'file': path.name, 'size_m': (high - low).round(4).tolist(), 'lowest_point': round(float(low[2]), 4), 'triangles': total,
        'meshes': len(objects), 'materials': sorted(m for m in unlit if m), 'images': images,
        'animations': [a.name for a in bpy.data.actions], 'armatures': [a.name for a in bpy.data.armatures],
        'warnings': warnings, 'objects': sorted(objects, key=lambda o: -o['triangles']),
    }, Vector((low + high) / 2), float(np.linalg.norm(high - low))


def photograph(folder, centre, reach):
    """Six neutral views in one image: front, back, left, right, top, three-quarter."""
    scene, tile = bpy.context.scene, 480
    for o in scene.objects:
        if o.type in {'LIGHT', 'CAMERA'}: o.hide_render = True
    scene.render.engine = 'BLENDER_WORKBENCH'
    scene.display.shading.light = 'STUDIO'
    scene.display.shading.color_type = 'MATERIAL'
    scene.display.shading.show_cavity = True
    scene.display.shading.background_type, scene.display.shading.background_color = 'VIEWPORT', (.8, .8, .8)
    scene.render.film_transparent = False
    scene.render.resolution_x = scene.render.resolution_y = tile
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    camera = bpy.data.objects.new('inspector', bpy.data.cameras.new('inspector'))
    camera.data.type, camera.data.ortho_scale, camera.data.clip_end = 'ORTHO', reach * 1.03, reach * 4
    camera.data.clip_start = reach * .001
    scene.collection.objects.link(camera)
    scene.camera = camera
    sheet = np.ones((tile * 2, tile * 3, 4), np.float32)
    for i, way in enumerate([(0, -1, 0), (0, 1, 0), (1, 0, 0), (-1, 0, 0), (0, -.001, 1), (.7, -.9, .55)]):
        way = Vector(way).normalized()
        camera.matrix_world = Matrix.Translation(centre + way * reach * 1.5) @ way.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        shot = folder / f'view{i}.png'
        scene.render.filepath = str(shot)
        bpy.ops.render.render(write_still=True)
        image = bpy.data.images.load(str(shot))
        pixels = np.empty(tile * tile * 4, np.float32)
        image.pixels.foreach_get(pixels)
        row, column = 1 - i // 3, i % 3  # Blender stores the bottom row first
        sheet[row * tile:(row + 1) * tile, column * tile:(column + 1) * tile] = pixels.reshape(tile, tile, 4)
        bpy.data.images.remove(image)
        shot.unlink()
    out = bpy.data.images.new('sheet', tile * 3, tile * 2)
    out.pixels.foreach_set(sheet.ravel())
    out.filepath_raw, out.file_format = str(folder / 'sheet.png'), 'PNG'
    out.save()


arguments = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
if len(arguments) != 2: raise SystemExit(__doc__)
source, folder = Path(arguments[0]).resolve(), Path(arguments[1]).resolve()
load(source)
report, centre, reach = inspect(source)
folder.mkdir(parents=True)
(folder / 'report.json').write_text(json.dumps(report, indent=1), encoding='utf-8')
photograph(folder, centre, reach)
print(f"\n{report['file']}: {report['size_m']} m (Blender X, Y, Z up), lowest point {report['lowest_point']}, {report['triangles']:,} triangles in {report['meshes']} meshes")
print('Materials:', ', '.join(report['materials']))
for o in report['objects'][:12]: print(f"  {o['triangles']:>9,}  {' < '.join([o['name'], *o['parents'][:2]])}" + (f"  round about {o['round_about']}" if 'round_about' in o else ''))
for w in report['warnings'][:20]: print('Check:', w)
print('Wrote', folder)
