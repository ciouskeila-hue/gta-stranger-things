"""Render the Demogorgon GLB from four angles, ignoring importer junk.

Blender's glTF importer leaves an unparented `Icosphere` in the scene for this
file, and the shared render_creature.py frames the bounding box of everything,
so the creature came out tiny and off-centre. This helper drops meshes whose
names are not ours before framing, and can also force the petal bones open to
show that the flower-topology still hinges correctly.

Usage: blender.exe --background --python tools/render_dg.py -- <glb> <outdir> [size] [open_deg] [clay]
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
size = int(argv[2]) if len(argv) > 2 else 800
open_deg = float(argv[3]) if len(argv) > 3 else 0.0

os.makedirs(out_dir, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)

OURS = ('Torso', 'Neck', 'Skull', 'Jaw', 'Collar', 'Throat', 'Sternum',
        'Palm', 'Finger', 'Thumb', 'Claws', 'Leg', 'Toe', 'Dew', 'Foot',
        'Arm', 'Scapula', 'Vertebra', 'SpineRidge', 'Petal')
bogus = []
for ob in list(bpy.context.scene.objects):
    if ob.type == 'MESH' and not ob.name.startswith(OURS):
        bogus.append(ob.name)
        bpy.data.objects.remove(ob, do_unlink=True)
print('dropped', bogus)

# Clay mode (arg 5 = claw... see usage): flatten every material to one matte
# grey so the silhouette and the folds can be judged without colour noise.
clay = len(argv) > 4 and argv[4] == 'clay'
if clay:
    clay_mat = bpy.data.materials.new('Clay')
    clay_mat.use_nodes = True
    bsdf = clay_mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (0.42, 0.41, 0.40, 1.0)
    bsdf.inputs['Roughness'].default_value = 0.55
    for ob in bpy.context.scene.objects:
        if ob.type == 'MESH':
            ob.data.materials.clear()
            ob.data.materials.append(clay_mat)

rig = next((o for o in bpy.context.scene.objects if o.type == 'ARMATURE'), None)
if rig and open_deg:
    for b in rig.pose.bones:
        if b.name.startswith('petal_'):
            b.rotation_mode = 'XYZ'
            b.rotation_euler.x = math.radians(open_deg)
    bpy.context.view_layer.update()
    print('opened petals to', open_deg)

lo = Vector((1e9, 1e9, 1e9))
hi = Vector((-1e9, -1e9, -1e9))
dg = bpy.context.evaluated_depsgraph_get()
for ob in bpy.context.scene.objects:
    if ob.type != 'MESH':
        continue
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    for v in me.vertices:
        w = ev.matrix_world @ v.co
        for i in range(3):
            lo[i] = min(lo[i], w[i])
            hi[i] = max(hi[i], w[i])
    ev.to_mesh_clear()
center = (lo + hi) * 0.5
size_v = hi - lo
radius = max(size_v.length * 0.5, 0.5)
print('bounds', tuple(round(v, 3) for v in size_v), 'centre', tuple(round(v, 3) for v in center))

head = Vector((center.x, center.y, hi.z - size_v.z * 0.11))

sc = bpy.context.scene
sc.render.engine = 'BLENDER_EEVEE_NEXT'
sc.render.resolution_x = size
sc.render.resolution_y = size
sc.render.image_settings.file_format = 'PNG'
sc.render.film_transparent = False
# Blender 4.x defaults to the AgX view transform, which rolls off and
# desaturates hard. Renders of this creature came out flat grey even though the
# vertex colours were correct (verified in the GLB): the transform was eating
# the contrast. Standard keeps the values the artist authored.
sc.view_settings.view_transform = 'Standard'
sc.view_settings.look = 'None'
sc.view_settings.exposure = 0.0

w = bpy.data.worlds.new('w')
w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.24, 0.26, 0.29, 1)
w.node_tree.nodes['Background'].inputs[1].default_value = 0.45
sc.world = w

for name, loc, energy in (('key', (2.4, 3.0, 2.6), 2.2),
                          ('fill', (-3.0, 1.4, 1.6), 0.9),
                          ('rim', (-1.4, -3.0, 2.4), 1.3)):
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

# Frame from the vertical extent, not from the bounding sphere: a 2.5 m tall,
# 1 m wide creature does not fit the square render if you back off by radius.
half_fov = math.atan(18.0 / cam_data.lens)
fit = max(size_v.z, size_v.x * 1.15) * 0.5 / math.tan(half_fov) * 1.16
print('framing distance', round(fit, 2))

SHOTS = [
    ('front', 0.0, center, fit),
    ('threequarter', math.radians(50), center, fit),
    ('side', math.radians(90), center, fit),
    ('head', math.radians(18), head, fit * 0.30),
    ('back', math.radians(200), center, fit),
]
for name, ang, focus, dist in SHOTS:
    cam.location = focus + Vector((math.sin(ang) * dist, math.cos(ang) * dist, dist * 0.13))
    cam.rotation_euler = (focus - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = os.path.join(out_dir, 'demogorgon_' + name + '.png')
    bpy.ops.render.render(write_still=True)
    print('rendered', name)
print('DONE')