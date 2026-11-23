# neck_probe.py — 十一脖子接缝诊断（第二轮）：两种材质在接缝两边的“完整外观参数”
#   头部：底色贴图 × 顶点色、ORM（AO / 粗糙 / 金属）、法线贴图偏离；身体：皮肤贴图 × 顶点色、整身平均
#   另外把头部贴图里“下沿 4 cm 以内的三角形”所在的 UV 区域裁出来存成 PNG，看后颈那道暗线是不是贴图里的
#   blender -b --factory-startup --python tools/blender/neck_probe.py -- <eleven.glb> <outdir>
import bpy, sys, os, json, math
import numpy as np
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:]
GLB, OUTD = os.path.abspath(argv[0]), os.path.abspath(argv[1])
os.makedirs(OUTD, exist_ok=True)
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
si = [i for i, m in enumerate(me.materials) if m and 'skin' in m.name][0]
def tex_for(m, sock):
    for n in m.node_tree.nodes:
        if n.type == 'TEX_IMAGE' and n.image:
            for l in n.outputs['Color'].links:
                tgt = l.to_node
                if sock in l.to_socket.name: return n.image
                # 经过分离 / 法线贴图节点
                for o in tgt.outputs:
                    for l2 in o.links:
                        if sock in l2.to_socket.name: return n.image
    return None
def arr(im):
    W, H = im.size; return np.array(im.pixels[:], dtype=np.float32).reshape(H, W, 4), W, H
hm = me.materials[hi]
for n in hm.node_tree.nodes:
    if n.type == 'TEX_IMAGE' and n.image: print('head tex node', n.image.name, n.image.size[:], n.image.colorspace_settings.name, [(l.to_node.type, l.to_socket.name) for l in n.outputs['Color'].links])
imgB = tex_for(hm, 'Base'); imgN = tex_for(hm, 'Normal') or tex_for(hm, 'Color')
imgO = None
for n in hm.node_tree.nodes:
    if n.type == 'TEX_IMAGE' and n.image and n.image.name.startswith('ORM'): imgO = n.image
    if n.type == 'TEX_IMAGE' and n.image and n.image.name.startswith('Normal'): imgN = n.image
B, BW, BH = arr(imgB); O, OW, OH = arr(imgO); N, NW, NH = arr(imgN)
S, SW, SH = arr(tex_for(me.materials[si], 'Base'))
print('sizes base', BW, BH, 'orm', OW, OH, 'normal', NW, NH, 'skin', SW, SH)
uvl = me.uv_layers.active.data
col = me.color_attributes.active_color or (me.color_attributes[0] if len(me.color_attributes) else None)
def vcol(li, vi):
    if not col: return np.ones(3)
    d = col.data[li] if col.domain == 'CORNER' else col.data[vi]
    return np.array(d.color[:3])
def hv(w):
    d = w - neck; h = d.dot(axis); r = d - axis * h
    return h, r.length, math.atan2(r.dot(right), r.dot(fwd))
hmin = min(hv(MW @ me.vertices[me.loops[li].vertex_index].co)[0] for p in me.polygons if p.material_index == hi for li in p.loop_indices)
samp = lambda P, W, H, u, v: P[min(H - 1, int((v % 1) * H)), min(W - 1, int((u % 1) * W)), :3]
stat = {}
def acc(k, v):
    a = stat.setdefault(k, [np.zeros(len(v)), 0]); a[0] += v; a[1] += 1
uvbox = [1, 1, 0, 0]
for p in me.polygons:
    for li in p.loop_indices:
        vi = me.loops[li].vertex_index; w = MW @ me.vertices[vi].co
        h, r, ang = hv(w); h -= hmin
        u, v = uvl[li].uv
        back = abs(abs(ang) - math.pi) < math.pi / 4
        if p.material_index == hi:
            band = 'rim0-1' if h < 0.01 else 'rim1-2' if h < 0.02 else 'rim2-4' if h < 0.04 else 'up4-8' if h < 0.08 else 'face'
            c = samp(B, BW, BH, u, v) * vcol(li, vi); o = samp(O, OW, OH, u, v); nn = samp(N, NW, NH, u, v)
            acc(('H', band), np.concatenate([c, o, nn]))
            if back: acc(('Hback', band), np.concatenate([c, o, nn]))
            if h < 0.04:
                uvbox = [min(uvbox[0], u % 1), min(uvbox[1], v % 1), max(uvbox[2], u % 1), max(uvbox[3], v % 1)]
        elif p.material_index == si:
            c = samp(S, SW, SH, u, v) * vcol(li, vi)
            band = 'neck0-2' if -0.02 < h <= 0 else 'neck2-5' if -0.05 < h <= -0.02 else 'chest' if -0.15 < h <= -0.05 else 'body'
            acc(('S', band), c)
            if back and h > -0.05: acc(('Sback', band), c)
lum = lambda c: 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
res = {}
for k, (s, n) in sorted(stat.items()):
    m = s / n; res['|'.join(k)] = m.tolist() + [n]
    if k[0].startswith('H'): print(k, n, 'albedo', np.round(m[:3] * 255).astype(int), 'lum', round(lum(m[:3]) * 255), 'ORM', np.round(m[3:6], 3), 'nrm', np.round(m[6:9], 3))
    else: print(k, n, 'albedo', np.round(m[:3] * 255).astype(int), 'lum', round(lum(m[:3]) * 255))
print('head rim uv box', [round(x, 3) for x in uvbox])
json.dump(res, open(os.path.join(OUTD, 'probe.json'), 'w'))
# UV 区域裁图：底色 / ORM / 法线（各缩到最长边 1024）
x0, y0, x1, y1 = uvbox
def crop(P, W, H, name):
    a, b = int(x0 * W), int(y0 * H); c, d = int(x1 * W) + 1, int(y1 * H) + 1
    sub = P[b:d, a:c]
    im = bpy.data.images.new(name, sub.shape[1], sub.shape[0], alpha=False)
    im.pixels[:] = np.ascontiguousarray(sub).ravel()
    im.filepath_raw = os.path.join(OUTD, name + '.png'); im.file_format = 'PNG'; im.save()
    print('saved', name, sub.shape[1], sub.shape[0])
crop(B, BW, BH, 'rim_base'); crop(O, OW, OH, 'rim_orm'); crop(N, NW, NH, 'rim_nrm')
# 下沿三角形在 UV 上画成线框（看岛的边界在哪）
mask = np.zeros((BH, BW), dtype=np.float32)
for p in me.polygons:
    if p.material_index != hi: continue
    hs = [hv(MW @ me.vertices[me.loops[li].vertex_index].co)[0] - hmin for li in p.loop_indices]
    if min(hs) > 0.04: continue
    pts = [((uvl[li].uv[0] % 1) * BW, (uvl[li].uv[1] % 1) * BH) for li in p.loop_indices]
    for i in range(len(pts)):
        (ax, ay), (bx, by) = pts[i], pts[(i + 1) % len(pts)]
        n = int(max(abs(bx - ax), abs(by - ay))) + 1
        for t in np.linspace(0, 1, n):
            x, y = int(ax + (bx - ax) * t), int(ay + (by - ay) * t)
            if 0 <= x < BW and 0 <= y < BH: mask[y, x] = 1
W2 = np.stack([mask] * 3 + [np.ones_like(mask)], -1)
crop(np.maximum(B * 0.6, W2 * np.array([1, 0.2, 0.2, 1])), BW, BH, 'rim_wire')
print('NECK_PROBE_DONE')
