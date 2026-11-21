"""diag_shops.py - probe the exported GLBs: what material sits at each point?"""
import bpy
import os
import sys
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
GLB = os.path.abspath(os.path.join(HERE, '..', 'godot', 'assets', 'buildings'))

name = sys.argv[-1] if sys.argv[-1].endswith('.glb') else 'shop_main_street.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(GLB, name))
ob = [o for o in bpy.context.scene.objects if o.type == 'MESH'][0]
dg = bpy.context.evaluated_depsgraph_get()
me = ob.data
print('object', ob.name, 'verts', len(me.vertices), 'polys', len(me.polygons))
print('mats', [m.name for m in me.materials])

# count faces whose normal points -Y (towards the street) on the front wall
nmat = {}
for p in me.polygons:
    mn = me.materials[p.material_index].name
    d = p.normal
    key = 'front' if d.y < -0.9 else ('back' if d.y > 0.9 else
                                     ('left' if d.x < -0.9 else
                                      ('right' if d.x > 0.9 else
                                       ('up' if d.z > 0.9 else
                                        ('down' if d.z < -0.9 else 'oblique')))))
    nmat[(mn, key)] = nmat.get((mn, key), 0) + 1
for k in sorted(nmat):
    print('  %-20s %-8s %d' % (k[0], k[1], nmat[k]))

# ray casts from in front of the building towards +Y
print('\nray probes (origin -> +Y):')
for z in (6.0, 7.5):
    for x in (-3.0, 0.0, 3.0):
        o = Vector((x, -12.0, z))
        hit, loc, nor, idx, obj, mat = bpy.context.scene.ray_cast(
            dg, o, Vector((0, 1, 0)))
        if hit:
            mi = me.polygons[idx].material_index
            print('  x=%.1f z=%.1f  hit y=%.3f  normal=%s  mat=%s'
                  % (x, z, loc.y, tuple(round(v, 2) for v in nor),
                     me.materials[mi].name))
        else:
            print('  x=%.1f z=%.1f  MISS' % (x, z))