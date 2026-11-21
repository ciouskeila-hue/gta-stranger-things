"""Per-object world bounds of a GLB, to find stray or oversized geometry.

Usage: blender.exe --background --python tools/diag_bounds.py -- <glb>
"""
import bpy
import sys
from mathutils import Vector

argv = sys.argv
if '--' in argv:
    argv = argv[argv.index('--') + 1:]
src = argv[0]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)

dg = bpy.context.evaluated_depsgraph_get()
for ob in sorted(bpy.context.scene.objects, key=lambda o: o.name):
    if ob.type != 'MESH':
        continue
    ev = ob.evaluated_get(dg)
    me = ev.to_mesh()
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for v in me.vertices:
        w = ev.matrix_world @ v.co
        for i in range(3):
            lo[i] = min(lo[i], w[i])
            hi[i] = max(hi[i], w[i])
    ev.to_mesh_clear()
    print('%-14s x[%6.3f %6.3f] y[%6.3f %6.3f] z[%6.3f %6.3f]' % (
        ob.name, lo.x, hi.x, lo.y, hi.y, lo.z, hi.z))