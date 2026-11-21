"""diag2.py - list every face of a GLB whose vertices sit in a z/x window."""
import bpy
import os
import sys
from collections import Counter

HERE = os.path.dirname(os.path.abspath(__file__))
GLB = os.path.abspath(os.path.join(HERE, '..', 'godot', 'assets', 'buildings'))
a = sys.argv[sys.argv.index('--') + 1:]
name, zlo, zhi = a[0], float(a[1]), float(a[2])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=os.path.join(GLB, name))
ob = [o for o in bpy.context.scene.objects if o.type == 'MESH'][0]
me = ob.data
print('mats', [m.name for m in me.materials])
c = Counter()
area = {}
for p in me.polygons:
    zs = [me.vertices[v].co.z for v in p.vertices]
    ys = [me.vertices[v].co.y for v in p.vertices]
    if min(zs) >= zlo - 0.05 and max(zs) <= zhi + 0.05 and min(ys) < -2.9:
        nm = me.materials[p.material_index].name
        c[(nm, tuple(round(v, 2) for v in p.normal))] += 1
        area[nm] = area.get(nm, 0.0) + p.area
print('faces in window z %.2f..%.2f with y<-2.9:' % (zlo, zhi))
for k in sorted(c, key=lambda k: -c[k]):
    print('  %-18s n=%-12s %4d faces' % (k[0], k[1], c[k]))
print('area per material:', {k: round(v, 2) for k, v in
                             sorted(area.items(), key=lambda kv: -kv[1])})