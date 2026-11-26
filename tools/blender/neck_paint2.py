# neck_paint2.py — 十一头部贴图下沿重画（第二版）：
#   第一版的问题：参考色是在“顶点的 UV”上取的，下沿那几块 UV 岛的边上紧挨着原扫描里病号服的灰白色，
#   取到的参考色偏白；贴图缩小（游戏里 2048 / 1024）以后 mip 又把岛外的灰白、暗色渗进头部下沿 →
#   脖子一圈发灰发亮、后颈中间一道暗线。第二版：
#   1 参考色在三角形内部取（重心附近多点采样、取中位数），身体那一侧也一样
#   2 头部下沿 0–2.2 cm（原扫描在这里画着病号服领口）：换成正下方身体皮肤的外观（按 32 个方位，线性空间，贴图 × 顶点色）；
#     2.2–7 cm：头部原贴图按方位整体乘一个“身体 / 头部”的倍率（毛孔、后颈发茬都保留），7 cm 回到原样 ——
#     原扫描后颈 / 两侧的皮肤比身体亮一大截（亮度 170–194 对 133），过渡放在头部自己的脖子上、拉长到 5 cm，身体不动
#   3 同一条带里 ORM 的粗糙度 / 金属度 / AO 过渡到身体材质的值（0.55 / 0 / 1），法线贴图过渡到平的 ——
#     两边的高光、明暗在任何灯下都一样，不只是在一种灯下颜色凑得上
#   4 头部三角形覆盖之外的所有像素用 push-pull 填满（UV 岛外不再有病号服 / 暗色可以渗进来）
#   输出：base.jpg（2048）、normal.png（2048）、orm.jpg（1024），游戏里本来就缩到这个大小
#   blender -b --factory-startup --python tools/blender/neck_paint2.py -- <eleven.glb> <outdir> [bodyRough=0.55]
import bpy, sys, os, math, gc
import numpy as np
argv = sys.argv[sys.argv.index('--') + 1:]
GLB, OUTD = os.path.abspath(argv[0]), os.path.abspath(argv[1])
BODY_R = float(argv[2]) if len(argv) > 2 else 0.55
SZ = 2048
os.makedirs(OUTD, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=GLB)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
mesh = max((o for o in bpy.data.objects if o.type == 'MESH'), key=lambda o: len(o.data.vertices))
AW, MW = arm.matrix_world, mesh.matrix_world
def bone(n):
    for b in arm.data.bones:
        if b.name.replace('mixamorig:', '').replace('mixamorig', '') == n: return np.array(AW @ b.head_local)
neck, headp = bone('Neck'), bone('Head')
axis = (headp - neck) / np.linalg.norm(headp - neck)
fwd = np.array([0.0, -1.0, 0.0]); fwd = fwd - axis * fwd.dot(axis); fwd /= np.linalg.norm(fwd); right = np.cross(axis, fwd)
me = mesh.data
hi = [i for i, m in enumerate(me.materials) if m and 'head' in m.name][0]
si = [i for i, m in enumerate(me.materials) if m and 'skin' in m.name][0]
def img_named(mat, pre):
    for n in mat.node_tree.nodes:
        if n.type == 'TEX_IMAGE' and n.image and n.image.name.startswith(pre): return n.image
def any_img(mat):
    for n in mat.node_tree.nodes:
        if n.type == 'TEX_IMAGE' and n.image: return n.image
imB, imN, imO = img_named(me.materials[hi], 'Color'), img_named(me.materials[hi], 'Normal'), img_named(me.materials[hi], 'ORM')
imS = any_img(me.materials[si])
print('images', imB.name, imB.size[:], imN.name, imO.name, imO.size[:], 'skin', imS.name, imS.size[:])
def load(im, size):
    if size and tuple(im.size) != (size, size): im.scale(size, size)
    W, H = im.size; a = np.empty(W * H * 4, dtype=np.float32); im.pixels.foreach_get(a)
    return a.reshape(H, W, 4)[:, :, :3].copy(), W, H
# ---- 网格数据（向量化）
nv, nl, npoly = len(me.vertices), len(me.loops), len(me.polygons)
co = np.empty(nv * 3, dtype=np.float64); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
M = np.array(MW); co = co @ M[:3, :3].T + M[:3, 3]
lvi = np.empty(nl, dtype=np.int64); me.loops.foreach_get('vertex_index', lvi)
uv = np.empty(nl * 2, dtype=np.float64); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
pls = np.empty(npoly, dtype=np.int64); me.polygons.foreach_get('loop_start', pls)
plt = np.empty(npoly, dtype=np.int64); me.polygons.foreach_get('loop_total', plt)
pmi = np.empty(npoly, dtype=np.int64); me.polygons.foreach_get('material_index', pmi)
col = me.color_attributes.active_color or (me.color_attributes[0] if len(me.color_attributes) else None)
if col is not None:
    cc = np.empty(len(col.data) * 4, dtype=np.float32); col.data.foreach_get('color', cc); cc = cc.reshape(-1, 4)[:, :3]
    lcol = cc if col.domain == 'CORNER' else cc[lvi]
    print('vertex colors', col.name, col.domain, col.data_type)
else: lcol = np.ones((nl, 3), dtype=np.float32)
d = co - neck; hv = d @ axis; rv = d - np.outer(hv, axis)
rvl = np.linalg.norm(rv, axis=1); ang = np.arctan2(rv @ right, rv @ fwd)
hmin = hv[lvi[pls[pmi == hi]]].min()
for k in range(1, 3): pass
# 三角形（多边形扇形三角化）
tris = []
for s, t, m in zip(pls, plt, pmi):
    for k in range(1, t - 1): tris.append((s, s + k, s + k + 1, m))
tris = np.array(tris, dtype=np.int64)
TL, TM = tris[:, :3], tris[:, 3]
th = hv[lvi[TL]] - hmin                      # (n,3) 每个角的高度（相对头部下沿）
tc = np.cos(ang[lvi[TL]]); ts = np.sin(ang[lvi[TL]])
tr = rvl[lvi[TL]]
print('tris', len(TL), 'head', int((TM == hi).sum()), 'skin', int((TM == si).sum()), 'hmin', round(float(hmin), 4))
srgb2lin = lambda c: np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
lin2srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(np.maximum(c, 0), 1 / 2.4) - 0.055)
NS = 32
def sector_of(c, s): return ((np.arctan2(s, c) + math.pi) / (2 * math.pi) * NS).astype(int) % NS
BARY = np.array([[1 / 3, 1 / 3, 1 / 3], [0.6, 0.2, 0.2], [0.2, 0.6, 0.2], [0.2, 0.2, 0.6]])
def ref_colors(mat, P, W, H, h0, h1):
    sel = np.where((TM == mat) & (th.mean(1) > h0) & (th.mean(1) < h1) & (tr.mean(1) < 0.1))[0]
    buckets = [[] for _ in range(NS)]
    for b in BARY:
        u = (uv[TL[sel]] * b[None, :, None]).sum(1); c = (lcol[TL[sel]] * b[None, :, None]).sum(1)
        x = np.clip(((u[:, 0] % 1) * W).astype(int), 0, W - 1); y = np.clip(((u[:, 1] % 1) * H).astype(int), 0, H - 1)
        app = srgb2lin(P[y, x]) * c
        sc = sector_of((tc[sel] * b).sum(1), (ts[sel] * b).sum(1))
        for k, a in zip(sc, app): buckets[k].append(a)
    ref = np.zeros((NS, 3)); have = np.zeros(NS, bool)
    for k in range(NS):
        if len(buckets[k]) >= 3: ref[k] = np.median(np.array(buckets[k]), 0); have[k] = True
    for k in range(NS):
        if not have[k]:
            for dd in range(1, NS):
                for kk in ((k + dd) % NS, (k - dd) % NS):
                    if have[kk]: ref[k] = ref[kk]; break
                else: continue
                break
    ref = (np.roll(ref, 1, 0) + 2 * ref + np.roll(ref, -1, 0)) / 4
    return ref, int(sum(len(b) for b in buckets))
S_, SW, SH = load(imS, 0)
bodyRef, nb = ref_colors(si, S_, SW, SH, -0.02, 0.0)
del S_; gc.collect()
B, W, H = load(imB, SZ)
headRef, nh = ref_colors(hi, B, W, H, 0.032, 0.05)
L = lambda c: 0.2126 * c[..., 0] + 0.7152 * c[..., 1] + 0.0722 * c[..., 2]
print('body ref (srgb lum) by sector', [int(255 * float(lin2srgb(L(c)))) for c in bodyRef], nb)
print('head ref (srgb lum) by sector', [int(255 * float(lin2srgb(L(c)))) for c in headRef], nh)
N, _, _ = load(imN, SZ)
O, _, _ = load(imO, SZ)            # ORM 先放大到 2048 处理，存的时候再缩回 1024
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
cover = np.zeros((H, W), dtype=bool)
done = np.zeros((H, W), dtype=bool)          # 每个像素只处理一次（三角形边上的像素会被相邻三角形重复光栅化，乘法调色会叠加成网纹）
painted = 0
TOP = 0.072
def ring(R, c, s):
    f = (np.arctan2(s, c) + math.pi) / (2 * math.pi) * NS; k0 = np.floor(f).astype(int) % NS; k1 = (k0 + 1) % NS; t = (f - np.floor(f))[:, None]
    return R[k0] * (1 - t) + R[k1] * t
for ti in np.where(TM == hi)[0]:
    pts = uv[TL[ti]] % 1 * np.array([W, H])
    if pts[:, 0].max() - pts[:, 0].min() > W * 0.5: pts[:, 0] = np.where(pts[:, 0] < W * 0.5, pts[:, 0] + W, pts[:, 0])
    if pts[:, 1].max() - pts[:, 1].min() > H * 0.5: pts[:, 1] = np.where(pts[:, 1] < H * 0.5, pts[:, 1] + H, pts[:, 1])
    x0, y0 = np.floor(pts.min(0)).astype(int) - 1; x1, y1 = np.ceil(pts.max(0)).astype(int) + 1
    xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
    a, b, c = pts
    den = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
    if abs(den) < 1e-12:
        xi, yi = np.clip(pts[:, 0].astype(int) % W, 0, W - 1), np.clip(pts[:, 1].astype(int) % H, 0, H - 1); cover[yi, xi] = True; continue
    l1 = ((b[1] - c[1]) * (xs - c[0]) + (c[0] - b[0]) * (ys - c[1])) / den
    l2 = ((c[1] - a[1]) * (xs - c[0]) + (a[0] - c[0]) * (ys - c[1])) / den
    l3 = 1 - l1 - l2
    # 覆盖：往外扩 ~1.5 像素（边上的像素也算头部的，不让 push-pull 改它们）
    e = 1.5 / max(1.0, math.sqrt(abs(den)))
    m = (l1 >= -e) & (l2 >= -e) & (l3 >= -e)
    if not m.any(): continue
    yy, xx = ys[m].astype(int) % H, xs[m].astype(int) % W
    cover[yy, xx] = True
    if th[ti].min() > TOP: continue
    sel = ~done[yy, xx]
    if not sel.any(): continue
    yy, xx = yy[sel], xx[sel]; l1m, l2m, l3m = l1[m][sel], l2[m][sel], l3[m][sel]
    done[yy, xx] = True
    w1, w2, w3 = np.clip(l1m, 0, 1), np.clip(l2m, 0, 1), np.clip(l3m, 0, 1); ws = w1 + w2 + w3 + 1e-9; w1, w2, w3 = w1 / ws, w2 / ws, w3 / ws
    hh = w1 * th[ti, 0] + w2 * th[ti, 1] + w3 * th[ti, 2]
    cc_ = w1 * tc[ti, 0] + w2 * tc[ti, 1] + w3 * tc[ti, 2]; ss_ = w1 * ts[ti, 0] + w2 * ts[ti, 1] + w3 * ts[ti, 2]
    vc = lcol[TL[ti, 0]] * w1[:, None] + lcol[TL[ti, 1]] * w2[:, None] + lcol[TL[ti, 2]] * w3[:, None]
    wc = 1 - smooth(0.018, 0.026, hh)                    # 下沿 2.2 cm（原来画着领口）：直接换成正下方身体皮肤的外观 —— 和身体接上
    km = 1 - smooth(0.022, 0.07, hh)                     # 再往上到 7 cm：按方位整体调色（乘法，毛孔 / 发茬都留着），7 cm 回到原样
    wm = 1 - smooth(0.010, 0.034, hh)                    # 材质（粗糙度 / 金属 / AO）
    wn = 1 - smooth(0.008, 0.028, hh)                    # 法线贴图压平
    orig = srgb2lin(B[yy, xx])
    hr = ring(headRef, cc_, ss_)
    br = ring(bodyRef, cc_, ss_)
    fct = br / np.maximum(hr, 1e-4)
    shifted = orig * (1 + (fct - 1) * km[:, None])
    tgt = br / np.maximum(vc, 1e-3)
    ds = 0.3 * smooth(0.012, 0.03, hh)                   # 越往下越不留原贴图细节（最下面那一圈原来是领口花纹）
    det = np.clip(1 + ds * (L(orig) / np.maximum(L(hr), 1e-4) - 1), 0.92, 1.08)[:, None]
    newc = shifted * (1 - wc[:, None]) + tgt * det * wc[:, None]
    B[yy, xx] = np.clip(lin2srgb(newc), 0, 1)
    o = O[yy, xx]; O[yy, xx] = o * (1 - wm[:, None]) + np.array([1.0, BODY_R, 0.0])[None] * wm[:, None]
    n = N[yy, xx]; N[yy, xx] = n * (1 - wn[:, None]) + np.array([0.5, 0.5, 1.0])[None] * wn[:, None]
    painted += len(yy)
print('painted texels', painted, 'coverage', round(float(cover.mean()), 4))
# 身体倍率：头部参考外观 / 身体参考外观（线性、按 32 个方位；方位定义和 neckseam.js 一致：ang = atan2(r·right, r·fwd)，
# sector = (ang + π) / 2π · 32）
import json
fac = np.clip(headRef / np.maximum(bodyRef, 1e-4), 0.6, 2.2)
json.dump({'NS': NS, 'fac': fac.tolist(), 'head': headRef.tolist(), 'body': bodyRef.tolist()}, open(os.path.join(OUTD, 'neck_factors.json'), 'w'))
print('body factors (lum)', [round(float(L(f)), 2) for f in fac])
def pushpull(P, mask):
    # 覆盖以外的像素：按金字塔从粗到细把覆盖区的颜色“推”出去（UV 岛外不留任何别的颜色）
    levels = [(P * mask[..., None], mask.astype(np.float32))]
    while levels[-1][1].shape[0] > 1:
        c, w = levels[-1]
        h2, w2 = c.shape[0] // 2, c.shape[1] // 2
        c2 = c[:h2 * 2, :w2 * 2].reshape(h2, 2, w2, 2, 3).sum((1, 3)); ww = w[:h2 * 2, :w2 * 2].reshape(h2, 2, w2, 2).sum((1, 3))
        levels.append((c2, ww))
    c, w = levels[-1]; up = c / np.maximum(w, 1e-6)[..., None]
    for c, w in reversed(levels[:-1]):
        up2 = np.repeat(np.repeat(up, 2, 0), 2, 1)[:c.shape[0], :c.shape[1]]
        have = w > 1e-6
        up = np.where(have[..., None], c / np.maximum(w, 1e-6)[..., None], up2)
        # 粗层带过来的颜色在边上软一点：部分覆盖的格子按覆盖比例混
        cov = np.clip(w / (4.0 ** 0), 0, 1)
    out = np.where(mask[..., None], P, up)
    return out.astype(np.float32)
B = pushpull(B, cover); N = pushpull(N, cover); O = pushpull(O, cover)
# 法线重新归一化（push-pull 平均出来的长度不是 1）
nv3 = N * 2 - 1; nv3 /= np.maximum(np.linalg.norm(nv3, axis=2, keepdims=True), 1e-6); N = (nv3 + 1) / 2
def save(P, name, fmt, cs, q=92):
    Hh, Ww = P.shape[:2]
    im = bpy.data.images.new(name, Ww, Hh, alpha=False)
    if cs: im.colorspace_settings.name = cs
    px = np.ones((Hh, Ww, 4), dtype=np.float32); px[:, :, :3] = np.clip(P, 0, 1)
    im.pixels.foreach_set(px.ravel())
    path = os.path.join(OUTD, name)
    im.filepath_raw = path; im.file_format = fmt
    bpy.context.scene.render.image_settings.quality = q
    try: im.save(quality=q)
    except TypeError: im.save()
    print('saved', path, os.path.getsize(path))
    bpy.data.images.remove(im)
save(B, 'base.jpg', 'JPEG', None, 92); del B; gc.collect()
save(N, 'normal.png', 'PNG', 'Non-Color'); del N; gc.collect()
O2 = O.reshape(SZ // 2, 2, SZ // 2, 2, 3).mean((1, 3)); del O
save(O2, 'orm.jpg', 'JPEG', 'Non-Color', 95)
print('NECK_PAINT2_DONE')
