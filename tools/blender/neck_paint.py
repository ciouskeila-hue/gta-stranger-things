# neck_paint.py — 十一头部贴图下沿重画：原模型脖子最下面那一圈贴图里画着病号服领口（白色锯齿），
# 头接到新身体上以后这一圈露在外面。把头部材质里“离头部下沿 2.2 cm 以内”的三角形在贴图上光栅化，
# 每个像素按高度往该方位的皮肤颜色（同一方位、2.5–4 cm 高处的头部皮肤平均色）混过去，
# 越靠下沿混得越多（下沿 8 mm 以内完全是皮肤色，只保留一点原来的明暗起伏）。
#   blender -b --factory-startup --python tools/blender/neck_paint.py -- <eleven.glb> <out.jpg>
import bpy, sys, os, math
import numpy as np
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:]
GLB, OUTJ = os.path.abspath(argv[0]), os.path.abspath(argv[1])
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
fwd = Vector((0, -1, 0)); fwd = (fwd - axis * fwd.dot(axis)).normalized(); right = axis.cross(fwd)
me = mesh.data
hi = [i for i, m in enumerate(me.materials) if m and 'head' in m.name][0]
mat = me.materials[hi]
img = None
for n in mat.node_tree.nodes:
    if n.type == 'TEX_IMAGE' and n.image and any(l.to_socket.name.startswith('Base') for l in n.outputs['Color'].links): img = n.image
if img is None: img = next(n.image for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image)
W, H = img.size
P = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)
print('head texture', img.name, W, H)
uvl = me.uv_layers.active.data
def hv(vi):
    w = MW @ me.vertices[vi].co; d = w - neck; h = d.dot(axis); r = d - axis * h
    return h, math.atan2(r.dot(right), r.dot(fwd))
hmin = min(hv(me.loops[li].vertex_index)[0] for p in me.polygons if p.material_index == hi for li in p.loop_indices)
# 每个方位（16 份）的皮肤参考色：2.5–4 cm 高处头部三角形覆盖的像素平均
NS = 16
ref = np.zeros((NS, 3)); cnt = np.zeros(NS)
faces = []
for p in me.polygons:
    if p.material_index != hi or len(p.loop_indices) != 3: continue
    hs = [hv(me.loops[li].vertex_index) for li in p.loop_indices]
    hc = sum(h for h, _ in hs) / 3 - hmin
    ang = math.atan2(sum(math.sin(a) for _, a in hs), sum(math.cos(a) for _, a in hs))
    s = int(((ang + math.pi) / (2 * math.pi)) * NS) % NS
    uvs = [tuple(uvl[li].uv) for li in p.loop_indices]
    if 0.032 < hc < 0.046:
        for u, v in uvs:
            x = min(W - 1, int((u % 1) * W)); y = min(H - 1, int((v % 1) * H))
            ref[s] += P[y, x, :3]; cnt[s] += 1
    if hc < 0.036: faces.append((uvs, [h - hmin for h, _ in hs], s))
for s in range(NS):
    if cnt[s] == 0:
        nb = [k for k in range(NS) if cnt[k] > 0]
        k = min(nb, key=lambda k: min(abs(k - s), NS - abs(k - s))); ref[s] = ref[k] / cnt[k]; cnt[s] = 1
    else: ref[s] /= cnt[s]
# 参考色在方位上平滑一下
ref = (np.roll(ref, 1, 0) + 2 * ref + np.roll(ref, -1, 0)) / 4
print('reference skin (lum*255) by sector', [int(255 * (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2])) for c in ref])
print('faces in band', len(faces))
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(max(0.0, min(1.0, (x - a) / (b - a))))
painted = 0
done = np.zeros((H, W), dtype=bool)
for uvs, hs, s in faces:
    pts = np.array([[(u % 1) * W, (v % 1) * H] for u, v in uvs])
    # UV 跨了接缝（u 环绕）的三角形跳过
    if pts[:, 0].max() - pts[:, 0].min() > W * 0.5 or pts[:, 1].max() - pts[:, 1].min() > H * 0.5: continue
    x0, y0 = np.floor(pts.min(0)).astype(int) - 1; x1, y1 = np.ceil(pts.max(0)).astype(int) + 1
    x0, y0 = max(0, x0), max(0, y0); x1, y1 = min(W - 1, x1), min(H - 1, y1)
    if x1 < x0 or y1 < y0: continue
    xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
    a, b, c = pts
    den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
    if abs(den) < 1e-9: continue
    l1 = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / den
    l2 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / den
    l3 = 1 - l1 - l2
    m = (l1 >= -0.08) & (l2 >= -0.08) & (l3 >= -0.08)            # 稍微往外扩一点，盖住三角形边上的像素（防止 mip 渗色）
    if not m.any(): continue
    h = l1 * hs[0] + l2 * hs[1] + l3 * hs[2]
    w = 1 - np.vectorize(lambda x: smooth(0.012, 0.031, x))(h)
    yy, xx = (ys[m] - 0.5).astype(int), (xs[m] - 0.5).astype(int)
    ww = w[m]
    sel = ~done[yy, xx]
    yy, xx, ww = yy[sel], xx[sel], ww[sel]
    if not len(yy): continue
    orig = P[yy, xx, :3]
    lum = orig @ np.array([0.2126, 0.7152, 0.0722]); rl = ref[s] @ np.array([0.2126, 0.7152, 0.0722])
    # 保留一点原来的明暗（±，压到 25%），颜色换成参考皮肤色
    detail = np.clip((lum - rl) * 0.25, -0.05, 0.05)[:, None]
    tgt = np.clip(ref[s][None, :] + detail, 0, 1)
    P[yy, xx, :3] = orig * (1 - ww[:, None]) + tgt * ww[:, None]
    done[yy, xx] = True
    painted += len(yy)
print('painted texels', painted)
out = bpy.data.images.new('neckfix', W, H, alpha=False)
out.pixels[:] = P.ravel()
out.filepath_raw = OUTJ; out.file_format = 'JPEG'
bpy.context.scene.render.image_settings.quality = 92
out.save()
print('NECK_PAINT_DONE', OUTJ, os.path.getsize(OUTJ))
