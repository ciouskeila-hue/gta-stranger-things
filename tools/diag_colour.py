"""Dump the vertex-colour range of a GLB, per mesh, to check the paint landed.

Usage: blender.exe --background --python tools/diag_colour.py -- <glb>
"""
import bpy
import sys

argv = sys.argv
if '--' in argv:
    argv = argv[argv.index('--') + 1:]
src = argv[0]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)

allmin = [9.0, 9.0, 9.0]
allmax = [-9.0, -9.0, -9.0]
for ob in bpy.context.scene.objects:
    if ob.type != 'MESH':
        continue
    ca = ob.data.color_attributes
    if not ca:
        print('NO COLOUR', ob.name)
        continue
    layer = ca[0]
    vals = [c for c in layer.data]
    r = [c.color[0] for c in vals]
    g = [c.color[1] for c in vals]
    b = [c.color[2] for c in vals]
    for i, ch in enumerate((r, g, b)):
        allmin[i] = min(allmin[i], min(ch))
        allmax[i] = max(allmax[i], max(ch))
    if ob.name in ('Torso', 'Arm_l', 'Leg_l'):
        print('MESH', ob.name, 'n', len(vals),
              'r', round(min(r), 4), round(sum(r) / len(r), 4), round(max(r), 4))
print('GLOBAL', [round(v, 4) for v in allmin], [round(v, 4) for v in allmax])