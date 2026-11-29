# tools/blender/silhouette.py — 静态人物网格（转正、缩放后）正面 / 侧面轮廓，ASCII 打出来定关节用
#   blender -b --factory-startup --python tools/blender/silhouette.py -- <static.glb> <rotZdeg> <HT> [step=0.015] [x0 x1 z0 z1]
import bpy, sys, math
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
a = sys.argv[sys.argv.index('--') + 1:]
src, rz, HT = a[0], float(a[1]), float(a[2]); st = float(a[3]) if len(a) > 3 else 0.015
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
bpy.ops.import_scene.gltf(filepath=src)
ms = [o for o in bpy.data.objects if o.type == 'MESH']
bpy.context.view_layer.update()
V = []; F = []
for o in ms:
    b = len(V); V += [o.matrix_world @ v.co for v in o.data.vertices]; F += [[b + i for i in p.vertices] for p in o.data.polygons]
R = Matrix.Rotation(math.radians(rz), 3, 'Z'); V = [R @ p for p in V]
lo = Vector([min(p[i] for p in V) for i in range(3)]); hi = Vector([max(p[i] for p in V) for i in range(3)])
k = HT / (hi.z - lo.z); c = (lo + hi) / 2
V = [Vector(((p.x - c.x) * k, (p.y - c.y) * k, (p.z - lo.z) * k)) for p in V]
bvh = BVHTree.FromPolygons(V, F)
win = [float(x) for x in a[4:8]] if len(a) >= 8 else [-0.40, 0.40, 0.0, HT]
def thick(x, z, axis):
    # 沿 +y（正面图）或 +x（侧面图）打一串射线，记所有交点，返回 (进, 出) 的范围（没有就 None）
    o = Vector((x, -1.0, z)) if axis == 'y' else Vector((-1.0, x, z)); d = Vector((0, 1, 0)) if axis == 'y' else Vector((1, 0, 0))
    hits = []; p = o.copy()
    for _ in range(20):
        h = bvh.ray_cast(p, d, 3.0)
        if h[0] is None: break
        hits.append(h[0].y if axis == 'y' else h[0].x); p = h[0] + d * 0.0005
    return (min(hits), max(hits)) if hits else None
for axis, name in (('y', 'FRONT x'), ('x', 'SIDE y')):
    print('SIL', name, 'from', win[0], 'to', win[1], 'step', st)
    zs = [win[3] - i * st for i in range(int((win[3] - win[2]) / st) + 1)]
    xs = [win[0] + i * st for i in range(int((win[1] - win[0]) / st) + 1)]
    for z in zs:
        row = ''.join('#' if thick(x, z, axis) else '.' for x in xs)
        print('SIL %5.3f %s' % (z, row))
