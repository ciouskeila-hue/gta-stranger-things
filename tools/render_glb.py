"""Render every GLB in a folder so we can actually LOOK at the buildings.

The user's one hard rule for this project is "no ugly buildings". Triangle
counts and bounding boxes cannot answer that, so this writes a PNG per file
from a three-quarter view with a neutral studio light. Uses EEVEE next with
the scene's own materials so colours show up as they will in game.

Usage: python -I tools/render_glb.py <glb_dir_or_file> <out_dir> [--size 800]
"""
import bpy
import os
import sys
import math
from mathutils import Vector

argv = sys.argv
if '--' in argv:
    argv = argv[argv.index('--') + 1:]

src = argv[0]
out_dir = argv[1]
size = 800
if '--size' in argv:
    size = int(argv[argv.index('--size') + 1])

os.makedirs(out_dir, exist_ok=True)

files = []
if os.path.isdir(src):
    for f in sorted(os.listdir(src)):
        if f.lower().endswith('.glb'):
            files.append(os.path.join(src, f))
else:
    files = [src]


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def world_bounds():
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for ob in bpy.context.scene.objects:
        if ob.type != 'MESH':
            continue
        for c in ob.bound_box:
            w = ob.matrix_world @ Vector(c)
            lo.x = min(lo.x, w.x); lo.y = min(lo.y, w.y); lo.z = min(lo.z, w.z)
            hi.x = max(hi.x, w.x); hi.y = max(hi.y, w.y); hi.z = max(hi.z, w.z)
    if lo.x > hi.x:
        return Vector((0, 0, 0)), Vector((1, 1, 1))
    return lo, hi


report = []
for path in files:
    clear()
    try:
        bpy.ops.import_scene.gltf(filepath=path)
    except Exception as e:
        report.append(f'{os.path.basename(path)} IMPORT_FAIL {e}')
        continue

    tris = 0
    for ob in bpy.context.scene.objects:
        if ob.type == 'MESH':
            me = ob.data
            me.calc_loop_triangles()
            tris += len(me.loop_triangles)

    lo, hi = world_bounds()
    size_v = hi - lo
    center = (lo + hi) * 0.5
    radius = max(size_v.length * 0.5, 0.5)

    # camera: three-quarter view, slightly above
    cam_data = bpy.data.cameras.new('cam')
    cam_data.lens = 50
    cam = bpy.data.objects.new('cam', cam_data)
    bpy.context.scene.collection.objects.link(cam)
    d = radius * 2.6
    cam.location = center + Vector((d * 0.72, -d * 0.72, d * 0.45))
    direction = center - cam.location
    cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.camera = cam

    # key + fill so clapboard siding and roof shingles both read
    for name, loc, energy in (
        ('key', (d, -d, d), 4.0),
        ('fill', (-d, -d * 0.6, d * 0.5), 1.6),
        ('rim', (-d * 0.4, d, d * 0.8), 2.2),
    ):
        ld = bpy.data.lights.new(name, 'SUN')
        ld.energy = energy
        lo_ = bpy.data.objects.new(name, ld)
        lo_.location = center + Vector(loc)
        lo_.rotation_euler = (center - lo_.location).to_track_quat('-Z', 'Y').to_euler()
        bpy.context.scene.collection.objects.link(lo_)

    # neutral sky-grey background
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.58, 0.62, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 1.0
    bpy.context.scene.world = w

    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE_NEXT'
    sc.render.resolution_x = size
    sc.render.resolution_y = size
    sc.render.image_settings.file_format = 'PNG'
    sc.render.film_transparent = False
    sc.render.filepath = os.path.join(out_dir, os.path.splitext(os.path.basename(path))[0] + '.png')
    try:
        bpy.ops.render.render(write_still=True)
        ok = 'OK'
    except Exception as e:
        ok = 'RENDER_FAIL ' + str(e)[:80]
    report.append(f'{os.path.basename(path)} {ok} tris={tris} size={size_v.x:.1f}x{size_v.y:.1f}x{size_v.z:.1f}')

print('\n'.join(report))
