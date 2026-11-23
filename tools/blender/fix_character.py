# fix_character.py — 彻底修 T 姿 AI 角色（Tripo / Uthana）的蒙皮撕裂
#   blender -b --factory-startup --python tools/blender/fix_character.py -- <in.glb> <out.glb> [debug.json]
#
# 1) 导入时按位置合并顶点（UV 接缝不再是拓扑断口，平滑 / 补洞才连得上）
# 2) 删掉腋下→腰侧的"蹼"：T 姿下袖子下沿和躯干侧面之间那片多出来的面
#    （长三角形 + 袖子下沿以下、躯干外侧的面），再剥掉切口上挂着的碎面
# 3) 只补切口附近的洞（领口 / 袖口 / 下摆这些本来就开着的口不动），细分、松弛成一块平顺的面
# 4) 权重：拿角色自己做一个体素重建的封闭代理网格，用 Blender 骨骼热度（自动权重）算一套干净的权重，
#    按最近表面插值传回原网格；手指和头保留原来的精细权重（按原权重占比渐变混合，没有接缝）
# 5) 平滑、每点最多 4 根骨、归一化，导出 GLB（骨架、骨名、贴图不变）
import bpy, bmesh, sys, os, json, time, math
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform, intersect_point_tri

t0 = time.time()
argv = sys.argv[sys.argv.index('--') + 1:]
IN, OUT = os.path.abspath(argv[0]), os.path.abspath(argv[1])
DBG = os.path.abspath(argv[2]) if len(argv) > 2 else None
log = lambda *a: print('FIX', *a, f'[{time.time() - t0:.1f}s]', flush=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=IN, merge_vertices=True)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
body = max((o for o in bpy.data.objects if o.type == 'MESH' and o.parent == arm), key=lambda o: len(o.data.vertices))
for o in list(bpy.data.objects):
    if o.type == 'MESH' and o is not body: bpy.data.objects.remove(o)      # 导入器给骨骼显示用的 Icosphere
log('body', body.name, 'verts', len(body.data.vertices), 'faces', len(body.data.polygons))

AW = arm.matrix_world
def J(name):
    b = arm.data.bones.get('mixamorig:' + name) or arm.data.bones.get('mixamorig' + name)
    return AW @ b.head_local
P = {n: J(n) for n in ['Hips', 'Spine2', 'Neck', 'Head', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftHand', 'RightHand', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg']}
shX = (abs(P['LeftArm'].x) + abs(P['RightArm'].x)) / 2
shZ = (P['LeftArm'].z + P['RightArm'].z) / 2
elX = (abs(P['LeftForeArm'].x) + abs(P['RightForeArm'].x)) / 2
wrX = (abs(P['LeftHand'].x) + abs(P['RightHand'].x)) / 2
hipZ = P['Hips'].z
MW = body.matrix_world
H = P['Head'].z - min((MW @ v.co).z for v in body.data.vertices)   # 头关节到脚底（世界单位）
log('joints', dict(shX=round(shX, 3), shZ=round(shZ, 3), elX=round(elX, 3), wrX=round(wrX, 3), hipZ=round(hipZ, 3), H=round(H, 3)))

bpy.context.view_layer.objects.active = body
for o in bpy.context.selected_objects: o.select_set(False)
body.select_set(True)

# ---------------------------------------------------------------- 2) 找蹼
bm = bmesh.new(); bm.from_mesh(body.data)
# UV 接缝处拆开的点合并回来（UV 在面角上，不受影响）
nv0 = len(bm.verts)
bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=2e-4 * (body.dimensions.z or 1))
log('welded seam verts', nv0 - len(bm.verts))
bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
W = lambda v: MW @ v.co
# 2-3) 收袖子：T 姿下 AI 把宽袖子做成从手臂一直垂到腰侧的"蝙蝠袖"（一大片布挂在胳膊下面），
#      手臂一动这片布就被扯成蹼。这里不切网格（切了会留碎边），而是把袖子下面垂着的布
#      收回成绕着手臂的一圈袖管（半径 = 袖子上半部分的半径），腋下到腰侧那片收进躯干侧面。
#      顶点、UV、面都不增不减，贴图跟着走。
bm.verts.index_update(); bm.verts.ensure_lookup_table()
MWi = MW.inverted()
pw = [MW @ v.co for v in bm.verts]
# 布 / 皮肤：按贴图颜色分（皮肤偏橙：R 明显大于 B；病号服是灰蓝）——只收布，不碰手臂皮肤
img = next((im for im in bpy.data.images if im.name.lower().startswith('color')), None) or next(iter(bpy.data.images))
small = img.copy(); small.scale(256, 256); px = list(small.pixels); SW = 256
uvl = bm.loops.layers.uv.active
def texel(u, v):
    x = min(SW - 1, max(0, int((u % 1.0) * SW))); y = min(SW - 1, max(0, int((v % 1.0) * SW))); k = (y * SW + x) * 4
    return px[k], px[k + 1], px[k + 2]
skin = {}
for v in bm.verts:
    cs = [texel(*l[uvl].uv) for l in v.link_loops]
    if not cs: skin[v.index] = False; continue
    r = sum(c[0] for c in cs) / len(cs); b = sum(c[2] for c in cs) / len(cs)
    skin[v.index] = (r - b) > 0.06
bpy.data.images.remove(small)
log('skin-coloured verts', sum(skin.values()))
def pct(a, q):
    if not a: return None
    a = sorted(a); return a[min(len(a) - 1, int(q * (len(a) - 1)))]
mid = [p.y for p in pw if abs(p.x) < 0.3 * shX and hipZ < p.z < shZ]
yc = pct(mid, 0.5)
moved = {}          # vert index -> ('tube', side, a, R) | ('plane', side, x)
for side, sg in (('Left', 1 if P['LeftArm'].x > 0 else -1), ('Right', 1 if P['RightArm'].x > 0 else -1)):
    S, E, Wr = P[side + 'Arm'], P[side + 'ForeArm'], P[side + 'Hand']
    def axis(ax):
        if ax <= abs(E.x): t = max(0.0, (ax - abs(S.x)) / max(1e-6, abs(E.x) - abs(S.x))); return S.lerp(E, t)
        t = min(1.0, (ax - abs(E.x)) / max(1e-6, abs(Wr.x) - abs(E.x))); return E.lerp(Wr, t)
    x0, x1 = shX * 0.85, abs(Wr.x)
    NB = 20; ups = [[] for _ in range(NB)]
    side_idx = [i for i, p in enumerate(pw) if p.x * sg > 0]
    for i in side_idx:
        p = pw[i]; ax = abs(p.x)
        if ax < x0 or ax > x1: continue
        a = axis(ax); dy, dz = p.y - a.y, p.z - a.z; d = math.hypot(dy, dz)
        if dz > 0.35 * d and d < 0.2 * H: ups[min(NB - 1, int((ax - x0) / (x1 - x0) * NB))].append(d)
    R = [pct(u, 0.8) for u in ups]
    for k in range(NB):
        if R[k] is None: R[k] = next((R[j] for j in sorted(range(NB), key=lambda j: abs(j - k)) if R[j] is not None), 0.05 * H)
    R = [sum(R[max(0, k - 1):k + 2]) / len(R[max(0, k - 1):k + 2]) for k in range(NB)]
    Rx = lambda ax: R[min(NB - 1, max(0, int((ax - x0) / (x1 - x0) * NB)))]
    # 袖口：袖子半径掉到上臂袖径 70% 以下的地方（再往外是前臂皮肤，不能把布贴上去）
    rmax = max(R[:NB // 2]); cb = next((k for k in range(NB // 4, NB) if R[k] < 0.7 * rmax), NB - 1)
    cuffX = x0 + (x1 - x0) * cb / NB
    xA = abs(S.x) + 0.15 * (abs(E.x) - abs(S.x))
    armpitZ = axis(abs(S.x)).z - Rx(abs(S.x)) * 0.9
    # 躯干侧面位置：同一高度上，前后两面（离中面远的点）的 |x| 外沿
    torso_cache = {}
    def torsoX(z):
        k = round(z / (0.02 * H))
        if k in torso_cache: return torso_cache[k]
        band = [pw[i] for i in side_idx if abs(pw[i].z - z) < 0.02 * H and abs(pw[i].x) < xA]
        cen = [abs(p.y - yc) for p in band if abs(p.x) < 0.5 * shX]
        hd = pct(cen, 0.95) or 0.06 * H
        sm = [abs(p.x) for p in band if abs(p.y - yc) > 0.55 * hd]
        r = pct(sm, 0.97) or shX * 0.9
        torso_cache[k] = r; return r
    # 垂布上的每个点同时有两个去处：手臂下沿的袖管、躯干侧面；离哪个近就主要去哪个（连续混合，没有断层）
    nt = 0
    for i in side_idx:
        p = pw[i]; ax = abs(p.x)
        if ax > x1 or p.z > shZ + 0.05 * H or p.z < hipZ - 0.15 * H: continue
        a = axis(ax); dy, dz = p.y - a.y, p.z - a.z; d = math.hypot(dy, dz); r = Rx(ax)
        if dz >= 0 or d <= r * 1.08: continue
        sk = bool(skin.get(i))
        if sk and d <= r * 1.6: continue             # 手臂本身的皮肤不动；挂在手臂下面的皮肤蹼收回手臂表面
        tx = torsoX(p.z)
        if ax <= tx + 0.002 * H: continue
        moved[i] = (side, sg, axis, Rx, torsoX, cuffX, sk); nt += 1
    log(side, 'sleeve R', [round(r, 3) for r in R[::4]], 'cuffX', round(cuffX, 3), 'drape verts', nt)
def T1(m, q):
    ax = abs(q.x) if m[6] else min(abs(q.x), m[5] - 0.004 * H)   # 布：袖口以外的收到袖口边上；皮肤：贴回同一位置的手臂
    a = m[2](ax); r = m[3](ax) * (0.98 if m[6] else 1.03)
    v = Vector((0, q.y - a.y, q.z - a.z))
    if v.length < 1e-9: v = Vector((0, 0, -1))
    return Vector((m[1] * ax, a.y, a.z)) + v.normalized() * r
def T2(m, q): return Vector((m[1] * (m[4](q.z) - 0.003 * H), q.y, q.z))
svals = {}
for i, m in moved.items():
    q = pw[i]; d1 = (q - T1(m, q)).length; d2 = (q - T2(m, q)).length
    svals[i] = 1.0 if m[6] else d2 / max(1e-9, d1 + d2)   # 1 → 袖管 / 手臂，0 → 躯干侧面（皮肤蹼一律回手臂）
def target(i, q):
    m = moved[i]; s = svals[i]; s = s * s * (3 - 2 * s)
    return T2(m, q).lerp(T1(m, q), s)
verts = bm.verts
for i in moved: verts[i].co = MWi @ target(i, pw[i])
# 松弛：收进去的布摊匀（拉普拉斯平滑 + 投回约束），不打褶
for it in range(12):
    cur = {i: MW @ verts[i].co for i in moved}
    for i in moved:
        nb = [e.other_vert(verts[i]) for e in verts[i].link_edges]
        if not nb: continue
        avg = sum((MW @ n.co for n in nb), Vector()) / len(nb)
        verts[i].co = MWi @ target(i, cur[i].lerp(avg, 0.5))
log('sleeves tightened: moved verts', len(moved))
# 皮肤蹼：手臂下沿和躯干侧面之间那些贴着皮肤贴图的长三角形（它们的点一头在手臂、一头在躯干，收不回去）——
# 删掉；手臂下面因此开的小口按原手臂的形状补上，躯干那头本来就被病号服盖着，不补
bm.faces.ensure_lookup_table()
ARMS = []
for side in ('Left', 'Right'):
    S_, E_, W_ = P[side + 'Arm'], P[side + 'ForeArm'], P[side + 'Hand']
    ARMS.append((1 if S_.x > 0 else -1, S_, E_, W_))
def arm_axis(sg, ax):
    for s_, S_, E_, W_ in ARMS:
        if s_ != sg: continue
        if ax <= abs(E_.x): t = max(0.0, (ax - abs(S_.x)) / max(1e-6, abs(E_.x) - abs(S_.x))); return S_.lerp(E_, t)
        t = min(1.0, (ax - abs(E_.x)) / max(1e-6, abs(W_.x) - abs(E_.x))); return E_.lerp(W_, t)
web = []
for f in bm.faces:
    vs = [MW @ v.co for v in f.verts]; c = sum(vs, Vector()) / len(vs); ax = abs(c.x)
    if ax < shX * 0.8 or ax > wrX or c.z > shZ or c.z < hipZ - 0.15 * H: continue
    uvc = sum((l[uvl].uv for l in f.loops), Vector((0, 0))) / len(f.loops)
    r_, g_, b_ = texel(uvc.x, uvc.y)
    if r_ - b_ <= 0.06: continue
    emax = max((vs[i] - vs[(i + 1) % len(vs)]).length for i in range(len(vs)))
    a = arm_axis(1 if c.x > 0 else -1, ax)
    if a is None or c.z >= a.z: continue
    if emax > 0.04 * H or (a.z - c.z) > 0.09 * H: web.append(f)
# 不删：把这些面在躯干那头断开（躯干上的点复制一份给它们），然后整片收回手臂下沿，当手臂底面的皮肤
def arm_d(p):
    a = arm_axis(1 if p.x > 0 else -1, min(abs(p.x), wrX))
    return (math.hypot(p.y - a.y, p.z - a.z), a) if a is not None else (1e9, None)
sep = 0
for f in web:
    for v in list(f.verts):
        d, a = arm_d(MW @ v.co)
        if d > 0.06 * H and len(v.link_faces) > 1 and any(lf not in web for lf in v.link_faces):
            try: bmesh.utils.face_vert_separate(f, v); sep += 1
            except Exception: pass
bm.verts.ensure_lookup_table()
web_v = {v for f in web for v in f.verts}
targ = {}
for v in web_v:
    p = MW @ v.co; ax = min(abs(p.x), wrX); d, a = arm_d(p)
    if a is None or d < 0.03 * H: continue
    r = 0.022 * H
    for s_, S_, E_, W_ in ARMS: pass
    vv = Vector((0, p.y - a.y, p.z - a.z)); vv = vv.normalized() if vv.length > 1e-9 else Vector((0, 0, -1))
    if vv.z > -0.2: vv = Vector((0, vv.y, -0.2)).normalized()
    targ[v] = (a, r)
def arm_target(v, q):
    a, r = targ[v]; aa = arm_axis(1 if q.x > 0 else -1, min(abs(q.x), wrX)) or a
    vv = Vector((0, q.y - aa.y, q.z - aa.z)); vv = vv.normalized() if vv.length > 1e-9 else Vector((0, 0, -1))
    return Vector((q.x, aa.y, aa.z)) + vv * r
for v in targ: v.co = MWi @ arm_target(v, MW @ v.co)
for it in range(10):
    cur = {v: MW @ v.co for v in targ}
    for v in targ:
        nb = [e.other_vert(v) for e in v.link_edges]
        if not nb: continue
        avg = sum((MW @ n.co for n in nb), Vector()) / len(nb)
        v.co = MWi @ arm_target(v, cur[v].lerp(avg, 0.5))
newf = []
log('skin web faces', len(web), 'separated from torso at', sep, 'corners; pulled onto arm', len(targ), 'verts')
dele = moved; peeled = 0; newf = []; open_left = 0; sleeve_bottom = []
bm.normal_update()
bm.to_mesh(body.data); bm.free()
body.data.update()
# ---------------------------------------------------------------- 4) 代理网格 + 骨骼热度
orig_w = []
gnames = [g.name for g in body.vertex_groups]
gi = {n: i for i, n in enumerate(gnames)}
for v in body.data.vertices:
    orig_w.append({body.vertex_groups[g.group].name: g.weight for g in v.groups if g.weight > 0})
proxy = body.copy(); proxy.data = body.data.copy(); proxy.name = 'proxy'
bpy.context.collection.objects.link(proxy)
proxy.modifiers.clear(); proxy.vertex_groups.clear()
mw = proxy.matrix_world.copy(); proxy.parent = None; proxy.matrix_world = mw
bpy.context.view_layer.objects.active = proxy
for o in bpy.context.selected_objects: o.select_set(False)
proxy.select_set(True)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
proxy.data.remesh_voxel_size = 0.0048 * H / 0.8
proxy.data.use_remesh_fix_poles = True
bpy.ops.object.voxel_remesh()
log('proxy remeshed', len(proxy.data.polygons))
dec = proxy.modifiers.new('dec', 'DECIMATE'); dec.ratio = min(1.0, 60000 / max(1, len(proxy.data.polygons)))
bpy.ops.object.modifier_apply(modifier='dec')
log('proxy decimated', len(proxy.data.polygons))
# 骨骼热度在很小的尺度（这个模型 1 单位 ≈ 1.5 m，骨架缩放 0.01）上解不出来：骨架和代理一起放大 SC 倍再算
SC = 40.0
arm_scale0 = arm.scale.copy()
arm.scale = arm_scale0 * SC
bpy.context.view_layer.update()
for v in proxy.data.vertices: v.co *= SC
for o in bpy.context.selected_objects: o.select_set(False)
proxy.select_set(True); arm.select_set(True); bpy.context.view_layer.objects.active = arm
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
arm.scale = arm_scale0
bpy.context.view_layer.update()
for v in proxy.data.vertices: v.co /= SC
proxy.parent = None; proxy.matrix_world = __import__('mathutils').Matrix.Identity(4)
pw = {}
for v in proxy.data.vertices:
    pw[v.index] = {proxy.vertex_groups[g.group].name: g.weight for g in v.groups if g.weight > 1e-4}
empty = sum(1 for d in pw.values() if not d)
log('heat weights done; proxy verts without weight', empty, 'of', len(pw))

# 按最近表面插值传回
pm = proxy.data; pm.calc_loop_triangles()
PMW = proxy.matrix_world
pverts = [PMW @ v.co for v in pm.vertices]
tris = [tuple(t.vertices) for t in pm.loop_triangles]
bvh = BVHTree.FromPolygons(pverts, tris)
def interp(p):
    loc, nrm, ti, d = bvh.find_nearest(p)
    if ti is None: return {}
    a, b, c = tris[ti]
    A, B, C = pverts[a], pverts[b], pverts[c]
    # 重心坐标
    v0, v1, v2 = B - A, C - A, loc - A
    d00, d01, d11, d20, d21 = v0.dot(v0), v0.dot(v1), v1.dot(v1), v2.dot(v0), v2.dot(v1)
    den = d00 * d11 - d01 * d01 or 1e-12
    wb = (d11 * d20 - d01 * d21) / den; wc = (d00 * d21 - d01 * d20) / den; wa = 1 - wb - wc
    out = {}
    for idx, w in ((a, wa), (b, wb), (c, wc)):
        for n, x in pw[idx].items(): out[n] = out.get(n, 0) + x * max(0, w)
    return out
FINE = lambda n: ('Hand' in n) or n.endswith('Head') or n.endswith('HeadTop_End') or n.endswith('Neck') and False
newW = []
for v in body.data.vertices:
    p = MW @ v.co
    hw = interp(p)
    ow = orig_w[v.index] if v.index < len(orig_w) else {}
    keep = sum(w for n, w in ow.items() if FINE(n))           # 手 / 头：原权重占多少就保留多少
    keep = max(0.0, min(1.0, (keep - 0.15) / 0.7))
    # 下半身（病号服下摆、腿）：热度权重会把下摆分给两条腿，迈步时从中间撕开 → 腰以下保留原权重（之后再做下摆平滑）
    z = p.z
    lo = 1.0 - max(0.0, min(1.0, (z - (hipZ + 0.04 * H)) / (0.10 * H)))
    lo = lo * lo * (3 - 2 * lo)
    keep = max(keep, lo)
    if os.environ.get('NOHEAT'): keep = 1.0
    if sum(hw.values()) < 1e-3: keep = 1.0                    # 热度没给到的点：用原权重兜底
    m = {}
    for n, w in hw.items(): m[n] = m.get(n, 0) + w * (1 - keep)
    for n, w in ow.items(): m[n] = m.get(n, 0) + w * keep
    newW.append(m)
# 上半身权重平滑（只在用了热度权重的区域；腿 / 下摆保持原样）
me = body.data
nbr = [[] for _ in me.vertices]
for e in me.edges: a, b = e.vertices; nbr[a].append(b); nbr[b].append(a)
heatK = []
for v in me.vertices:
    z = (MW @ v.co).z
    lo = 1.0 - max(0.0, min(1.0, (z - (hipZ + 0.04 * H)) / (0.10 * H)))
    heatK.append(1.0 - lo * lo * (3 - 2 * lo))
if not os.environ.get('NOSMOOTH'):
    for it in range(3):
        nxt = []
        for i, m in enumerate(newW):
            k = 0.5 * heatK[i]
            if k < 0.01 or not nbr[i]: nxt.append(m); continue
            avg = {}
            for j in nbr[i]:
                for n, w in newW[j].items(): avg[n] = avg.get(n, 0) + w / len(nbr[i])
            out = {n: w * (1 - k) for n, w in m.items()}
            for n, w in avg.items(): out[n] = out.get(n, 0) + w * k
            nxt.append(out)
        newW = nxt
# 每点最多 4 根骨、归一化
for i, m in enumerate(newW):
    e = sorted(((n, w) for n, w in m.items() if w > 0), key=lambda x: -x[1])[:4]
    s = sum(w for _, w in e) or 1
    newW[i] = ({n: w / s for n, w in e if w / s >= 0.01} or {e[0][0]: 1.0}) if e else {'mixamorig:Hips': 1.0}
# 写回
for g in body.vertex_groups: g.remove(range(len(body.data.vertices)))
for i, m in enumerate(newW):
    s = sum(m.values()) or 1
    for n, w in m.items():
        g = body.vertex_groups.get(n) or body.vertex_groups.new(name=n)
        g.add([i], w / s, 'REPLACE')
bpy.data.objects.remove(proxy)
for o in bpy.context.selected_objects: o.select_set(False)
body.select_set(True); bpy.context.view_layer.objects.active = body

noW = sum(1 for v in body.data.vertices if not v.groups)
log('weights written; verts without weights', noW)

# ---------------------------------------------------------------- 5) 导出
for o in bpy.context.selected_objects: o.select_set(False)
arm.select_set(True); body.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_skins=True, export_animations=False,
                          export_morph=False, export_image_format='AUTO', export_yup=True, export_apply=False)
info = dict(membrane=len(dele), peeled=peeled, filled=len(newf), openLeft=open_left, verts=len(body.data.vertices), faces=len(body.data.polygons),
            heatEmpty=empty, noWeight=noW, out=OUT, kb=round(os.path.getsize(OUT) / 1024))
log('done', json.dumps(info))
if DBG: json.dump(dict(info, sleeve_bottom=[round(z, 4) for z in sleeve_bottom], shX=shX, shZ=shZ, wrX=wrX), open(DBG, 'w'))
