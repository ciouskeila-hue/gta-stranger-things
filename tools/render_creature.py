"""Render a creature GLB from several angles so the silhouette can be judged.

render_glb.py gives one three-quarter view; that is enough for a building, not
for a character. This renders four: front, three-quarter, side, and a head
close-up - the head is what the user said has to match the show.

Usage: blender.exe --background --python tools/render_creature.py -- <glb> <outdir> [size]
"""
import bpy
import math
import os
import sys
from mathutils import Vector

argv = sys.argv
if '--' in argv:
    argv = argv[argv.index('--') + 1:]
src = argv[0]
out_dir = argv[1]
size = int(argv[2]) if len(argv) > 2 else 700

os.makedirs(out_dir, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)

lo = Vector((1e9, 1e9, 1e9))
hi = Vector((-1e9, -1e9, -1e9))
for ob in bpy.context.scene.objects:
    if ob.type != 'MESH':
        continue
    for c in ob.bound_box:
        w = ob.matrix_world @ Vector(c)
        for i in range(3):
            lo[i] = min(lo[i], w[i])
            hi[i] = max(hi[i], w[i])
center = (lo + hi) * 0.5
size_v = hi - lo
radius = max(size_v.length * 0.5, 0.5)
print('bounds', tuple(round(v, 3) for v in size_v), 'centre', tuple(round(v, 3) for v in center))

# A head close-up needs the head position, which is the top of the bounding box
# minus a little. The exporter writes with export_yup, so the creature's +Y in
# Blender comes back as +Y on import: it faces +Y, and the camera therefore has
# to sit on the +Y side to see the face. (The first version of this script put
# the camera at -Y and spent a whole iteration reviewing the back of the skull,
# which is why it looked like the petals were missing.)
head = Vector((center.x, center.y, hi.z - size_v.z * 0.10))

sc = bpy.context.scene
sc.render.engine = 'BLENDER_EEVEE_NEXT'
sc.render.resolution_x = size
sc.render.resolution_y = size
sc.render.image_settings.file_format = 'PNG'
sc.render.film_transparent = False

w = bpy.data.worlds.new('w')
w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.28, 0.30, 0.33, 1)
w.node_tree.nodes['Background'].inputs[1].default_value = 0.85
sc.world = w

for name, loc, energy in (('key', (3.0, 3.0, 3.2), 5.0),
                          ('fill', (-3.0, 1.6, 2.0), 2.2),
                          ('rim', (-1.2, -3.0, 3.0), 3.4)):
    ld = bpy.data.lights.new(name, 'SUN')
    ld.energy = energy
    ob = bpy.data.objects.new(name, ld)
    ob.location = Vector(loc) * radius
    ob.rotation_euler = (center - ob.location).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(ob)

cam_data = bpy.data.cameras.new('cam')
cam_data.lens = 55
cam = bpy.data.objects.new('cam', cam_data)
sc.collection.objects.link(cam)
sc.camera = cam

SHOTS = [
    ('front', 0.0, center, radius * 2.35),
    ('threequarter', math.radians(48), center, radius * 2.35),
    ('side', math.radians(90), center, radius * 2.35),
    ('head', math.radians(20), head, radius * 0.92),
]
for name, ang, focus, dist in SHOTS:
    cam.location = focus + Vector((math.sin(ang) * dist, math.cos(ang) * dist, dist * 0.18))
    cam.rotation_euler = (focus - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = os.path.join(out_dir, 'demogorgon_' + name + '.png')
    bpy.ops.render.render(write_still=True)
    print('rendered', name)
print('DONE')