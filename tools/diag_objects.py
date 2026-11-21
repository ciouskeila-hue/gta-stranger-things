"""Render the GLB front-on with each mesh in its own flat colour.

Used to identify an unknown sliver of geometry by its colour. Prints the
object -> colour table so the render can be read back.

Usage: blender.exe --background --python tools/diag_objects.py -- <glb> <out.png>
"""
import bpy
import math
import sys
from mathutils import Vector

argv = sys.argv
if '--' in argv:
    argv = argv[argv.index('--') + 1:]
src = argv[0]
out = argv[1]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)

OURS = ('Torso', 'Neck', 'Skull', 'Jaw', 'Collar', 'Throat', 'Sternum',
        'Palm', 'Finger', 'Thumb', 'Claws', 'Leg', 'Toe', 'Dew', 'Foot',
        'Arm', 'Scapula', 'SpineRidge', 'Petal')
for ob in list(bpy.context.scene.objects):
    if ob.type == 'MESH' and not ob.name.startswith(OURS):
        bpy.data.objects.remove(ob, do_unlink=True)

PALETTE = [
    (1, 0, 0), (0, 1, 0), (0, 0, 1), (1, 1, 0), (1, 0, 1), (0, 1, 1),
    (1, .5, 0), (.5, 0, 1), (0, .5, 0), (.5, .5, .5), (1, .8, .8),
    (.2, .2, .2), (.8, 1, .2), (.2, 1, .8), (.8, .2, 1), (1, .2, .5),
]
objs = sorted([o for o in bpy.context.scene.objects if o.type == 'MESH'],
              key=lambda o: o.name)


def hue_col(i, n):
    """Evenly spread hues, alternating lightness so adjacent parts differ."""
    h = (i * 0.618033988) % 1.0
    light = 0.45 if i % 2 == 0 else 0.90
    import colorsys
    return colorsys.hsv_to_rgb(h, 0.95, light)


for i, ob in enumerate(objs):
    m = bpy.data.materials.new('id_%d' % i)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    emit = nt.nodes.new('ShaderNodeEmission')
    col = hue_col(i, len(objs))
    emit.inputs[0].default_value = (*col, 1)
    emit.inputs[1].default_value = 1.0
    outp = nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(emit.outputs[0], outp.inputs[0])
    ob.data.materials.clear()
    ob.data.materials.append(m)
    print('ID %-14s %s' % (ob.name, tuple(round(c, 2) for c in col)))

lo = Vector((1e9, 1e9, 1e9))
hi = Vector((-1e9, -1e9, -1e9))
for ob in objs:
    for v in ob.data.vertices:
        w = ob.matrix_world @ v.co
        for k in range(3):
            lo[k] = min(lo[k], w[k])
            hi[k] = max(hi[k], w[k])
center = (lo + hi) * 0.5
size_v = hi - lo
print('bounds', tuple(round(v, 3) for v in size_v))

sc = bpy.context.scene
sc.render.engine = 'BLENDER_EEVEE_NEXT'
sc.render.resolution_x = 600
sc.render.resolution_y = 600
sc.view_settings.view_transform = 'Standard'
sc.render.filepath = out

cam_data = bpy.data.cameras.new('cam')
cam_data.lens = 55
cam = bpy.data.objects.new('cam', cam_data)
sc.collection.objects.link(cam)
sc.camera = cam
half_fov = math.atan(18.0 / cam_data.lens)
fit = max(size_v.z, size_v.x * 1.15) * 0.5 / math.tan(half_fov) * 1.16
cam.location = center + Vector((0.0, fit, fit * 0.06))
cam.rotation_euler = (center - cam.location).to_track_quat('-Z', 'Y').to_euler()

w = bpy.data.worlds.new('w')
w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.15, 0.15, 0.17, 1)
w.node_tree.nodes['Background'].inputs[1].default_value = 1.0
sc.world = w
bpy.ops.render.render(write_still=True)
print('DONE')