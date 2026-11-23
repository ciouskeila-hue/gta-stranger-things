# neck_profile.py — 十一脖子接缝诊断：按“沿脖子的高度 h × 绕脖子的方位”统计两种材质的反照率
#   （贴图颜色 × 顶点色），看暗带到底在头部贴图上还是在身体贴图上。
#   blender -b --factory-startup --python tools/blender/neck_profile.py -- <eleven.glb> [out.json]
import bpy, sys, os, json, math
import numpy as np
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:]
GLB = os.path.abspath(argv[0]); OUT = os.path.abspath(argv[1]) if len(argv) > 1 else None
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
mesh = max((o for o in bpy.data.objects if o.type == 'MESH'), key=lambda o: len(o.data.vertices))
AW, MW = arm.matrix_world, mesh.matrix_world
def bone(n):
    for b in arm.data.bones:
        if b.name.replace('mixamorig:', '').replace('mixamorig', '') == n: return AW @ b.head_local
neck, head = bone('Neck'), bone('Head')
axis = (head - neck).normalized()
me = mesh.data
mats = [m.name if m else '' for m in me.materials]
print('materials', mats)
# textures
def img_of(m):
    for n in m.node_tree.nodes:
        if n.type == 'TEX_IMAGE' and n.image:
            for l in n.outputs['Color'].links:
                if l.to_socket.name == 'Base Color' or 'Base' in l.to_socket.name: return n.image
    for n in m.node_tree.nodes:
        if n.type == 'TEX_IMAGE' and n.image: return n.image
imgs = {}
for i, m in enumerate(me.materials):
    if m and ('skin' in m.name or 'head' in m.name):
        im = img_of(m); W, H = im.size
        imgs[i] = (np.array(im.pixels[:], dtype=np.float32).reshape(H, W, 4)[:, :, :3], W, H)
        print('tex', m.name, im.name, W, H)
uvl = me.uv_layers.active.data
col = me.color_attributes.active_color or (me.color_attributes[0] if len(me.color_attributes) else None)
print('color attr', col.name if col else None, col.domain if col else None)
def vcol(li, vi):
    if not col: return np.ones(3)
    d = col.data[li] if col.domain == 'CORNER' else col.data[vi]
    return np.array(d.color[:3])
# 前方（glTF +Z 朝前 → Blender -Y）
fwd = Vector((0, -1, 0)); fwd = (fwd - axis * fwd.dot(axis)).normalized(); right = axis.cross(fwd)
# 头部材质的最低处（沿轴）
hi = [i for i, m in enumerate(me.materials) if m and 'head' in m.name][0]
si = [i for i, m in enumerate(me.materials) if m and 'skin' in m.name][0]
hmin = min(((MW @ me.vertices[me.loops[li].vertex_index].co) - neck).dot(axis) for p in me.polygons if p.material_index == hi for li in p.loop_indices)
print('neck->head len', round((head - neck).length, 4), 'head material min h', round(hmin, 4))
SECT = ['前', '左前', '左', '左后', '后', '右后', '右', '右前']
bins = {}
for p in me.polygons:
    if p.material_index not in imgs: continue
    P, W, H = imgs[p.material_index]
    for li in p.loop_indices:
        vi = me.loops[li].vertex_index
        w = MW @ me.vertices[vi].co
        h = (w - neck).dot(axis) - hmin
        if h < -0.09 or h > 0.06: continue
        r = w - neck - axis * (w - neck).dot(axis)
        if r.length < 1e-6: continue
        ang = math.atan2(r.dot(right), r.dot(fwd))           # 0 = 前，+ = 右
        s = int(round(-ang / (math.pi / 4))) % 8                 # 绕一圈 8 个方位（顺序：前、左前、左……）
        u, v = uvl[li].uv
        x = int((u % 1) * W); y = int((v % 1) * H)
        x0, x1, y0, y1 = max(0, x - 2), min(W, x + 3), max(0, y - 2), min(H, y + 3)
        c = P[y0:y1, x0:x1].reshape(-1, 3).mean(0) * vcol(li, vi)
        k = ('H' if p.material_index == hi else 'S', s, int(math.floor(h / 0.005)))
        a = bins.setdefault(k, [np.zeros(3), 0]); a[0] += c; a[1] += 1
lum = lambda c: float(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2])
rows = []
for s in range(8):
    line = []
    for b in range(-18, 12):
        cell = []
        for m in 'SH':
            a = bins.get((m, s, b))
            cell.append(f"{m}{lum(a[0] / a[1]) * 255:4.0f}" if a and a[1] >= 2 else f"{m}   -")
        line.append(f"{b * 0.5:+5.1f}cm " + ' '.join(cell))
    rows.append((SECT[s], line))
for name, line in rows:
    print('=====', name)
    for l in line: print('  ', l)
if OUT:
    json.dump({f"{k[0]}|{k[1]}|{k[2]}": [*(v[0] / v[1]).tolist(), v[1]] for k, v in bins.items()}, open(OUT, 'w'))
print('NECK_PROFILE_DONE')
