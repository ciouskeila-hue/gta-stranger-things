# tools/blender/fit_probe.py — 绑骨前量数据：参考骨架（关节位置、骨长）和静态网格（各高度的截面：分了几块、每块的 x 范围 / 中心）
#   blender -b --factory-startup --python tools/blender/fit_probe.py -- <static.glb> <rigged_ref.glb>
import bpy, sys, math
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
bpy.ops.import_scene.gltf(filepath=a[1])
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
AW = arm.matrix_world
meshes = [o for o in bpy.data.objects if o.type == 'MESH' and o.parent == arm or (o.type == 'MESH' and any(m.type == 'ARMATURE' for m in o.modifiers))]
bpy.context.view_layer.update()
zs = [(o.matrix_world @ v.co).z for o in meshes for v in o.data.vertices]
print('REF mesh z', round(min(zs), 3), round(max(zs), 3), 'meshes', [o.name for o in meshes])
for b in arm.data.bones:
    h = AW @ b.head_local; t = AW @ b.tail_local
    print('REFB', b.name, 'parent', b.parent.name if b.parent else '-', 'h', tuple(round(c, 3) for c in h), 't', tuple(round(c, 3) for c in t), 'len', round((t - h).length, 3))
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
bpy.ops.import_scene.gltf(filepath=a[0])
ms = [o for o in bpy.data.objects if o.type == 'MESH']
bpy.context.view_layer.update()
P = [o.matrix_world @ v.co for o in ms for v in o.data.vertices]
lo = Vector([min(p[i] for p in P) for i in range(3)]); hi = Vector([max(p[i] for p in P) for i in range(3)])
print('ST bbox', tuple(round(c, 3) for c in lo), tuple(round(c, 3) for c in hi), 'verts', len(P))
H = hi.z - lo.z
# 截面：每 2% 身高一层，x 方向按 1 cm 格子找连续的块
for k in range(50):
    z0 = lo.z + H * k / 50; z1 = z0 + H / 50
    xs = sorted(p.x for p in P if z0 <= p.z < z1)
    if not xs: continue
    cell = H * 0.012
    blocks = []; s = xs[0]; prev = xs[0]
    for x in xs[1:]:
        if x - prev > cell: blocks.append((s, prev)); s = x
        prev = x
    blocks.append((s, prev))
    ys = [p.y for p in P if z0 <= p.z < z1]
    print('SL %2d z %.3f-%.3f n %5d y %.3f..%.3f blocks %s' % (k, z0, z1, len(xs), min(ys), max(ys), ' '.join('[%.3f,%.3f]' % b for b in blocks)))
