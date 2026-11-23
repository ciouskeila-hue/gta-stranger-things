# neck_viz.py — 头部贴图里“离头部下沿 0–8 cm”的那些三角形：原贴图 + 每 1 cm 一条等高线（看病号服领口花纹画到了多高）
#   blender -b --factory-startup --python tools/blender/neck_viz.py -- <eleven.glb> <out.png>
import bpy, sys, os, math
import numpy as np
argv = sys.argv[sys.argv.index('--') + 1:]
GLB, OUTP = os.path.abspath(argv[0]), os.path.abspath(argv[1])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
mesh = max((o for o in bpy.data.objects if o.type == 'MESH'), key=lambda o: len(o.data.vertices))
AW, MW = arm.matrix_world, mesh.matrix_world
def bone(n):
    for b in arm.data.bones:
        if b.name.replace('mixamorig:', '').replace('mixamorig', '') == n: return np.array(AW @ b.head_local)
neck, headp = bone('Neck'), bone('Head'); axis = (headp - neck) / np.linalg.norm(headp - neck)
me = mesh.data
hi = [i for i, m in enumerate(me.materials) if m and 'head' in m.name][0]
im = next(n.image for n in me.materials[hi].node_tree.nodes if n.type == 'TEX_IMAGE' and n.image and n.image.name.startswith('Color'))
SZ = 2048; im.scale(SZ, SZ)
P = np.empty(SZ * SZ * 4, dtype=np.float32); im.pixels.foreach_get(P); P = P.reshape(SZ, SZ, 4)
nv, nl = len(me.vertices), len(me.loops)
co = np.empty(nv * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); M = np.array(MW); co = co @ M[:3, :3].T + M[:3, 3]
lvi = np.empty(nl, dtype=np.int64); me.loops.foreach_get('vertex_index', lvi)
uv = np.empty(nl * 2); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
hv = (co - neck) @ axis
polys = [p for p in me.polygons if p.material_index == hi]
hmin = min(hv[lvi[li]] for p in polys for li in p.loop_indices)
H = np.full((SZ, SZ), np.nan, dtype=np.float32)
box = [SZ, SZ, 0, 0]
for p in polys:
    L = list(p.loop_indices); hs = hv[lvi[L]] - hmin
    if hs.min() > 0.08: continue
    pts = uv[L] % 1 * SZ
    if pts[:, 0].ptp() > SZ / 2 or pts[:, 1].ptp() > SZ / 2: continue
    for k in range(1, len(L) - 1):
        a, b, c = pts[0], pts[k], pts[k + 1]; ha, hb, hc = hs[0], hs[k], hs[k + 1]
        x0, y0 = np.floor(np.minimum(np.minimum(a, b), c)).astype(int); x1, y1 = np.ceil(np.maximum(np.maximum(a, b), c)).astype(int)
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(den) < 1e-9: continue
        l1 = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / den; l2 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / den; l3 = 1 - l1 - l2
        m = (l1 >= 0) & (l2 >= 0) & (l3 >= 0)
        yy, xx = np.clip(ys[m].astype(int), 0, SZ - 1), np.clip(xs[m].astype(int), 0, SZ - 1)
        H[yy, xx] = l1[m] * ha + l2[m] * hb + l3[m] * hc
        if len(xx): box = [min(box[0], xx.min()), min(box[1], yy.min()), max(box[2], xx.max()), max(box[3], yy.max())]
out = P.copy()
out[np.isnan(H), :3] *= 0.25
Hf = np.nan_to_num(H, nan=-1)
cm = np.floor(Hf * 100)
edge = (np.abs(np.diff(cm, axis=0, prepend=cm[:1])) > 0) | (np.abs(np.diff(cm, axis=1, prepend=cm[:, :1])) > 0)
edge &= Hf >= 0
cols = [(1, 0, 0), (1, 0.5, 0), (1, 1, 0), (0, 1, 0), (0, 1, 1), (0, 0.4, 1), (0.7, 0, 1), (1, 0, 1), (1, 1, 1)]
for k in range(9):
    sel = edge & (cm == k)
    out[sel, 0], out[sel, 1], out[sel, 2] = cols[k]
x0, y0, x1, y1 = box; print('box', box)
sub = out[y0:y1 + 1, x0:x1 + 1]
img = bpy.data.images.new('viz', sub.shape[1], sub.shape[0], alpha=False); img.pixels.foreach_set(np.ascontiguousarray(sub).ravel())
img.filepath_raw = OUTP; img.file_format = 'PNG'; img.save()
print('NECK_VIZ_DONE', sub.shape)
