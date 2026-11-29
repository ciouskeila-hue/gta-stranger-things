# tools/blender/fit_probe2.py — 静态人物网格：转到朝 -y、缩到身高 HT（含帽子），脚踩 z=0；按 1 cm 一层打印截面（x 方向分块：左右手臂 / 腿 / 躯干）
#   blender -b --factory-startup --python tools/blender/fit_probe2.py -- <static.glb> <rotZdeg> <HT>
import bpy, sys, math
from mathutils import Vector, Matrix
a = sys.argv[sys.argv.index('--') + 1:]
src, rz, HT = a[0], float(a[1]), float(a[2])
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
bpy.ops.import_scene.gltf(filepath=src)
ms = [o for o in bpy.data.objects if o.type == 'MESH']
bpy.context.view_layer.update()
P = [o.matrix_world @ v.co for o in ms for v in o.data.vertices]
R = Matrix.Rotation(math.radians(rz), 3, 'Z'); P = [R @ p for p in P]
lo = Vector([min(p[i] for p in P) for i in range(3)]); hi = Vector([max(p[i] for p in P) for i in range(3)])
k = HT / (hi.z - lo.z); c = (lo + hi) / 2
P = [Vector(((p.x - c.x) * k, (p.y - c.y) * k, (p.z - lo.z) * k)) for p in P]
lo = Vector([min(p[i] for p in P) for i in range(3)]); hi = Vector([max(p[i] for p in P) for i in range(3)])
print('P2 bbox', tuple(round(x, 3) for x in lo), tuple(round(x, 3) for x in hi), 'scale', round(k, 4))
for zi in range(0, int(HT * 100) + 1, 2):
    z0 = zi / 100; z1 = z0 + 0.01
    S = [p for p in P if z0 <= p.z < z1]
    if not S: continue
    xs = sorted(S, key=lambda p: p.x)
    blocks = []; cur = [xs[0]]
    for p in xs[1:]:
        if p.x - cur[-1].x > 0.012: blocks.append(cur); cur = [p]
        else: cur.append(p)
    blocks.append(cur)
    desc = ' '.join('[%.3f..%.3f y%.3f..%.3f]' % (b[0].x, b[-1].x, min(q.y for q in b), max(q.y for q in b)) for b in blocks)
    print('P2 z %.2f n %4d %s' % (z0, len(S), desc))
