# 十一 m10 的外套（霍普的旧帆布/呢子工装外套，男款，穿在她身上偏大）
# 按她的身体截面放样出衣身 + 两只袖子 + 翻领 + 门襟纽扣 + 四个口袋，
# 离身体最小间隙推开，再按最近的身体表面传骨骼权重（下摆往 Hips 混、沿圈平滑），蒙皮到同一套 mixamorig 骨架。
# 用法：blender -b --factory-startup -P tools/blender/build_eleven_coat.py -- [--preview out_dir]
import bpy, bmesh, math, sys, os, random
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

ROOT = r"C:\Users\pc\gta-stranger-things"
SRC = ROOT + r"\web\assets\models\people\eleven.glb"
OUT = ROOT + r"\web\assets\models\people\eleven_coat.glb"
TEX = r"C:\Users\pc\agent-d\tex"
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
PREVIEW = argv[argv.index('--preview') + 1] if '--preview' in argv else None
NOEXPORT = '--noexport' in argv
random.seed(7)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
body = bpy.data.objects['Human']; rig = bpy.data.objects['Human.rig']
for o in list(bpy.data.objects):
    if o not in (body, rig): bpy.data.objects.remove(o)
BN = lambda n: 'mixamorig:' + n
bones = {b.name.replace('mixamorig:', ''): b for b in rig.data.bones}
H = lambda n: rig.matrix_world @ bones[n].head_local
Tl = lambda n: rig.matrix_world @ bones[n].tail_local

# ---------------------------------------------------------------- 身体数据
me = body.data
gname = {g.index: g.name.replace('mixamorig:', '') for g in body.vertex_groups}
NV = len(me.vertices)
CO = np.array([v.co[:] for v in me.vertices])
W = [dict((gname[g.group], g.weight) for g in v.groups if g.weight > 1e-4) for v in me.vertices]
def armw(w): return sum(x for k, x in w.items() if ('Arm' in k or 'Hand' in k))
def handw(w): return sum(x for k, x in w.items() if 'Hand' in k)
def headw(w): return sum(x for k, x in w.items() if k.startswith('Head') or 'Eye' in k)
AW = np.array([armw(w) for w in W]); HW = np.array([handw(w) for w in W]); HDW = np.array([headw(w) for w in W])
side = np.sign(CO[:, 0])
print('body verts', NV, 'z', CO[:, 2].min(), CO[:, 2].max())

# 身体 BVH：整身 / 只有躯干（不含胳膊）/ 只有胳膊
def bvh_of(mask_v):
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
    kill = [f for f in bm.faces if not all(mask_v[v.index] for v in f.verts)]
    bmesh.ops.delete(bm, geom=kill, context='FACES_ONLY')
    t = BVHTree.FromBMesh(bm); faces = [[v.index for v in f.verts] for f in bm.faces]; bm.free(); return t
ALL = np.ones(NV, bool)
bvh_all = bvh_of(ALL)
bvh_torso = bvh_of(AW < 0.5)
bvh_arm = bvh_of((AW > 0.5) | (CO[:, 2] > 1.05))
# 最近面插值权重
bm_all = bmesh.new(); bm_all.from_mesh(me); bm_all.faces.ensure_lookup_table(); bm_all.verts.ensure_lookup_table()
def near_w(p, tree):
    loc, nrm, fi, d = tree.find_nearest(p)
    if fi is None: return {}, None, None, 1e9
    # BVH 的 face 索引来自删减后的 bmesh：用位置重新在全身里找
    loc2, nrm2, fi2, d2 = bvh_all.find_nearest(loc)
    f = bm_all.faces[fi2]
    acc = {}; tot = 0
    for v in f.verts:
        k = 1.0 / (0.002 + (v.co - loc).length); tot += k
        for g, x in W[v.index].items(): acc[g] = acc.get(g, 0) + x * k
    return {g: x / tot for g, x in acc.items()}, loc, nrm, d

# ---------------------------------------------------------------- 衣身放样
HEM = 0.50
ZS = list(np.linspace(HEM, 1.10, 26)) + [1.12, 1.135, 1.15, 1.162, 1.174, 1.185, 1.195, 1.204]
NA = 48
def hull2d(P):
    P = sorted(set(map(tuple, P)))
    if len(P) < 3: return P
    def cr(o, a, b): return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in P:
        while len(lo) >= 2 and cr(lo[-2], lo[-1], p) <= 0: lo.pop()
        lo.append(p)
    for p in reversed(P):
        while len(up) >= 2 and cr(up[-2], up[-1], p) <= 0: up.pop()
        up.append(p)
    return lo[:-1] + up[:-1]
def ray_hull(hull, c, d):
    best = 0
    n = len(hull)
    for i in range(n):
        a = np.array(hull[i]); b = np.array(hull[(i + 1) % n]); e = b - a
        M = np.array([[d[0], -e[0]], [d[1], -e[1]]])
        if abs(np.linalg.det(M)) < 1e-12: continue
        t, s = np.linalg.solve(M, a - c)
        if t > 0 and -1e-6 <= s <= 1 + 1e-6: best = max(best, t)
    return best
torso_mask = (AW < 0.25) & (HDW < 0.3)
# 胸口截面中心（全身共用，衣服前片才能从胸口直着垂下来）
zc = 1.05
sl = torso_mask & (np.abs(CO[:, 2] - zc) < 0.015)
CY = (CO[sl, 1].min() + CO[sl, 1].max()) / 2
CXY = np.array([0.0, CY])
TH = [2 * math.pi * j / NA for j in range(NA)]
DIRS = [np.array([math.sin(t), -math.cos(t)]) for t in TH]   # θ=0 正前（-Y）
R = np.zeros((len(ZS), NA))
for i, z in enumerate(ZS):
    tol = 0.012 if z < 1.1 else 0.007
    s = torso_mask & (np.abs(CO[:, 2] - z) < tol)
    pts = CO[s][:, :2]
    hu = hull2d([tuple(np.round(p, 5)) for p in pts])
    for j in range(NA): R[i, j] = ray_hull(hu, CXY, DIRS[j])
# 放量：越往下越松；胸口以下前后片直着垂（不贴腰），大腿处 A 字外扩
def ease(z):
    # agent-d2：胸口放量 3 cm → 2.2 cm（之前像充了气），往下慢慢放到 4.5 cm
    if z > 1.15: return 0.014 + (1.204 - z) * 0.15
    if z > 0.95: return 0.022
    return 0.022 + (0.95 - z) * 0.05
Rb = R.copy()
for i, z in enumerate(ZS): R[i] += ease(z)
for _ in range(2):   # 沿圈平滑
    R = 0.25 * np.roll(R, 1, 1) + 0.5 * R + 0.25 * np.roll(R, -1, 1)
ic = int(np.argmin([abs(z - 1.02) for z in ZS]))
for i in range(ic - 1, -1, -1):   # 从胸口往下：不往里收太多（直身外套），下摆外扩
    z = ZS[i]; flare = 0.0018 if z < 0.78 else 0.0   # 湿透的厚布往下坠：A 字收一点，垂得更直
    R[i] = np.maximum(R[i], R[i + 1] * 0.985 + flare)
for _ in range(2):
    R[1:-1] = 0.25 * R[:-2] + 0.5 * R[1:-1] + 0.25 * R[2:]
# 下摆轻微不齐（布料垂坠的起伏）
for j in range(NA):
    R[0, j] *= 1 + 0.012 * math.sin(TH[j] * 5 + 0.7) + 0.008 * math.sin(TH[j] * 11)
# 竖向垂褶：腰以下越往下越深（门襟那一条不起褶）；背后肩胛下面几道浅褶
# agent-d2：褶子更深、更宽（湿布重，褶少而深），只往外鼓不往里收太多
for i, z in enumerate(ZS):
    for j in range(NA):
        th = TH[j]; dfront = min(abs(th), abs(2 * math.pi - th))
        keep = min(1, max(0, (dfront - 0.18) / 0.25))
        a = max(0, (0.92 - z) / 0.42) ** 1.2 * 0.019
        fold = math.sin(th * 6 + 0.9 + z * 2) * 0.65 + math.sin(th * 11 + 2.1 - z * 4) * 0.35
        fold = fold if fold > 0 else fold * 0.55
        R[i, j] += a * fold * keep
        dback = abs(th - math.pi)
        if 0.8 < z < 1.08 and dback < 0.7:
            R[i, j] += 0.003 * math.sin(th * 15 + 0.4) * math.sin((z - 0.8) / 0.28 * math.pi) * (1 - dback / 0.7)
# 领子：衣身最上一圈往上立起再外翻
neck_r = R[-1].copy()
COLLAR = [(0.03, 0.006), (0.058, 0.014), (0.064, 0.026), (0.05, 0.04), (0.024, 0.05)]   # (dz, dr)

verts = []; faces = []; uvs = {}; part = []; colk = []
def addv(p, pt, ck=1.0):
    verts.append(Vector(p)); part.append(pt); colk.append(ck); return len(verts) - 1
grid = []
rows = [(z, R[i]) for i, z in enumerate(ZS)]
for k, (dz, dr) in enumerate(COLLAR):
    zr = []
    for j in range(NA):
        f = 0.62 + 0.38 * (1 - math.cos(TH[j])) / 2   # 前面矮、后面高
        zr.append((ZS[-1] + dz * f, neck_r[j] + dr))
    rows.append(('collar', zr))
NROW_T = len(ZS)
for i, (z, rr) in enumerate(rows):
    line = []
    for j in range(NA):
        if z == 'collar': zz, r = rr[j]
        else: zz, r = z, rr[j]
        d = DIRS[j]
        ck = 1.0
        if i == 1: ck = 0.75                       # 下摆缉线
        th = TH[j]
        if z != 'collar' and min(abs(th - math.pi / 2), abs(th - 3 * math.pi / 2)) < 0.05: ck = 0.8   # 侧缝
        if i == NROW_T - 2: ck = 0.8               # 领口缝
        line.append(addv((CXY[0] + d[0] * r, CXY[1] + d[1] * r, zz), 1 if i >= NROW_T else 0, ck))
    grid.append(line)
# 第三套 UV「Fold」（glTF TEXCOORD_2）：整件外套一张不重复的褶皱法线图
#   衣身 u∈[0,0.58]（绕一圈）v∈[0,1]（下摆→领口）；左袖 u∈[0.58,0.78]、右袖 [0.78,0.98]，v = 肩→袖口；[0.985,1] 是平的
FOLD_BODY, FOLD_SL0, FOLD_SL1, FOLD_SLW, FOLD_FLAT = 0.58, 0.58, 0.78, 0.2, (0.993, 0.5)
SLV_L = {}
def quad(a, b, c, d, mat, uv=None, fuv=None):
    faces.append(((a, b, c, d), mat, uv, fuv))
for i in range(len(grid) - 1):
    for j in range(NA):
        j2 = (j + 1) % NA
        mat = 1 if i >= NROW_T - 1 else 0
        # UV：周向弧长 / 竖向高度（米），贴图 0.27 m 一格
        u0, u1 = j / NA * 1.3 / 0.27, (j + 1) / NA * 1.3 / 0.27
        v0, v1 = i * 0.024 / 0.27, (i + 1) * 0.024 / 0.27
        fu0, fu1 = j / NA * FOLD_BODY, (j + 1) / NA * FOLD_BODY
        fv0, fv1 = i / (len(grid) - 1), (i + 1) / (len(grid) - 1)
        quad(grid[i][j], grid[i][j2], grid[i + 1][j2], grid[i + 1][j], mat, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)],
             [(fu0, fv0), (fu1, fv0), (fu1, fv1), (fu0, fv1)] if mat == 0 else None)

# ---------------------------------------------------------------- 袖子
def sleeve(sd):
    pre = 'Left' if sd > 0 else 'Right'
    Sh = H(pre + 'Arm'); El = H(pre + 'ForeArm'); Wr = H(pre + 'Hand'); Sc = H(pre + 'Shoulder')
    P0 = Sh + (Sc - Sh) * 0.45 + Vector((0, 0, 0.01))
    P3 = Wr + (Wr - El).normalized() * 0.045
    path = [P0, Sh, El, Wr, P3]
    # 沿折线均匀取 24 个截面
    segs = [(path[k + 1] - path[k]).length for k in range(len(path) - 1)]; Ltot = sum(segs)
    NS, NR = 24, 16
    cs = []
    for s in range(NS):
        t = s / (NS - 1) * Ltot; k = 0
        while k < len(segs) - 1 and t > segs[k]: t -= segs[k]; k += 1
        c = path[k].lerp(path[k + 1], min(1, t / segs[k]))
        cs.append(c)
    tans = []
    for s in range(NS):
        a = cs[max(0, s - 1)]; b = cs[min(NS - 1, s + 1)]; tans.append((b - a).normalized())
    # 平行移动标架
    n0 = Vector((0, 0, 1)); n0 = (n0 - tans[0] * n0.dot(tans[0])).normalized()
    frames = []
    nn = n0
    for s in range(NS):
        t = tans[s]; nn = (nn - t * nn.dot(t)).normalized(); bb = t.cross(nn); frames.append((nn, bb))
    armv = np.where((AW > 0.5) & (side == sd) & (HW < 0.5))[0]
    ring_ids = []
    rr_all = []
    for s in range(NS):
        c = cs[s]; t = tans[s]; nn, bb = frames[s]
        rad = []
        rel = CO[armv] - np.array(c[:]); ax = rel @ np.array(t[:])
        selv = rel[np.abs(ax) < 0.02]
        for q in range(NR):
            a = 2 * math.pi * q / NR; dv = nn * math.cos(a) + bb * math.sin(a)
            if len(selv):
                pr = selv @ np.array(dv[:]); perp = selv - np.outer(selv @ np.array(t[:]), np.array(t[:]))
                cosang = pr / (np.linalg.norm(perp, axis=1) + 1e-9)
                m = pr[cosang > 0.85]
                rb = m.max() if len(m) else 0.03
            else: rb = 0.03
            rad.append(rb)
        rr_all.append(rad)
    rr_all = np.array(rr_all)
    for _ in range(2): rr_all = 0.25 * np.roll(rr_all, 1, 1) + 0.5 * rr_all + 0.25 * np.roll(rr_all, -1, 1)
    for s in range(NS):
        f = s / (NS - 1)
        # agent-d2：袖子瘦一圈（之前 ~12 cm 粗的圆管，像充了气）
        e = 0.015 if f < 0.5 else 0.015 + (f - 0.5) * 0.02
        rr_all[s] = np.maximum(rr_all[s] + e, 0.05 if f < 0.2 else (0.042 if f < 0.6 else 0.04))
    for _ in range(2): rr_all[1:-1] = 0.25 * rr_all[:-2] + 0.5 * rr_all[1:-1] + 0.25 * rr_all[2:]
    # 袖子太长：手腕那段堆起几道褶；肘弯里面压出两道
    s_el = int(round(sum(segs[:2]) / Ltot * (NS - 1)))
    for s in range(NS):
        f = s / (NS - 1)
        for q in range(NR):
            a = 2 * math.pi * q / NR
            if f > 0.7 and s < NS - 3: rr_all[s, q] += 0.006 * math.sin(s * 2.4 + q * 0.9) * (f - 0.7) / 0.3
            if abs(s - s_el) <= 2: rr_all[s, q] += 0.005 * math.cos(a * 2) * (1 - abs(s - s_el) / 3)
    for s in range(NS):
        c = cs[s]; nn, bb = frames[s]; line = []
        f = s / (NS - 1)
        for q in range(NR):
            a = 2 * math.pi * q / NR; dv = nn * math.cos(a) + bb * math.sin(a)
            r = rr_all[s, q]
            # 布往下坠：袖子下面那一侧松、上面贴着胳膊（截面是扁的，不是圆管）
            if 0.08 < f < 0.93: r += 0.007 * max(0.0, -dv.z) - 0.004 * max(0.0, dv.z)
            if s >= NS - 3: r += 0.007   # 翻卷的袖口
            ck = 0.72 if s in (1, NS - 3) else 1.0   # 袖窿缝 / 袖口折边的缝线暗一点
            line.append(addv(c + dv * r, 2 if sd > 0 else 3, ck))
        ring_ids.append(line)
    SLV_L[sd] = Ltot
    for s in range(NS - 1):
        for q in range(NR):
            q2 = (q + 1) % NR
            u0, u1 = q / NR * 0.35 / 0.27, (q + 1) / NR * 0.35 / 0.27
            v0, v1 = s * Ltot / (NS - 1) / 0.27, (s + 1) * Ltot / (NS - 1) / 0.27
            ox = FOLD_SL0 if sd > 0 else FOLD_SL1
            fu0, fu1 = ox + q / NR * FOLD_SLW, ox + (q + 1) / NR * FOLD_SLW
            fv0, fv1 = s / (NS - 1), (s + 1) / (NS - 1)
            quad(ring_ids[s][q], ring_ids[s][q2], ring_ids[s + 1][q2], ring_ids[s + 1][q], 0, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)],
                 [(fu0, fv0), (fu1, fv0), (fu1, fv1), (fu0, fv1)])
    return ring_ids
SL = sleeve(1); SR = sleeve(-1)

# ---------------------------------------------------------------- 最小间隙：离身体至少 gap（迭代推开 + 平滑）
def gap_of(i):
    p = part[i]
    if p == 1: return 0.012
    if p in (2, 3): return 0.013   # agent-d2：袖子贴胳膊近一点（瘦袖）
    return 0.018
def push(iters=4):
    for it in range(iters):
        for i, v in enumerate(verts):
            tree = bvh_all
            loc, nrm, fi, d = tree.find_nearest(v)
            if loc is None: continue
            g = gap_of(i)
            # 在身体里面还是外面：看到最近点的方向和法线
            dv = v - loc; inside = dv.dot(nrm) < 0
            if inside or d < g:
                verts[i] = loc + nrm * g
push(3)
# 网格拉普拉斯平滑（衣身网格 + 袖子网格），再推一次
def smooth_grid(G, wrap=True, k=0.4, it=2, fixed_rows=()):
    for _ in range(it):
        new = {}
        for a in range(len(G)):
            if a in fixed_rows: continue
            n = len(G[a])
            for b in range(n):
                nb = []
                if a > 0: nb.append(G[a - 1][b])
                if a < len(G) - 1: nb.append(G[a + 1][b])
                nb += [G[a][(b - 1) % n], G[a][(b + 1) % n]]
                avg = sum((verts[x] for x in nb), Vector()) / len(nb)
                new[G[a][b]] = verts[G[a][b]].lerp(avg, k)
        for x, p in new.items(): verts[x] = p
smooth_grid(grid, it=2); smooth_grid(SL, it=2); smooth_grid(SR, it=2)
push(2)

# ---------------------------------------------------------------- 衣身表面采样（贴口袋、门襟）
def surf(theta, z, off):
    # theta 弧度（0 正前），z 高度：在衣身网格上双线性插值
    jf = (theta % (2 * math.pi)) / (2 * math.pi) * NA; j0 = int(jf) % NA; j1 = (j0 + 1) % NA; fj = jf - int(jf)
    i0 = 0
    while i0 < NROW_T - 2 and ZS[i0 + 1] < z: i0 += 1
    fi = (z - ZS[i0]) / (ZS[i0 + 1] - ZS[i0]); fi = min(max(fi, 0), 1)
    P = lambda i, j: verts[grid[i][j]]
    p = (P(i0, j0) * (1 - fj) + P(i0, j1) * fj) * (1 - fi) + (P(i0 + 1, j0) * (1 - fj) + P(i0 + 1, j1) * fj) * fi
    tu = (P(i0, j1) - P(i0, j0)); tv = (P(i0 + 1, j0) - P(i0, j0))
    n = tu.cross(tv).normalized()
    if n.dot(Vector((p.x, p.y - CY, 0))) < 0: n = -n
    return p + n * off, n
def patch(th0, th1, z0, z1, off, nu, nv, mat, pt, ck=1.0, bulge=0.0):
    ids = []
    for a in range(nv + 1):
        row = []
        for b in range(nu + 1):
            th = th0 + (th1 - th0) * b / nu; z = z0 + (z1 - z0) * a / nv
            bu = bulge * math.sin(math.pi * b / nu) * math.sin(math.pi * a / nv)
            p, n = surf(th, z, off + bu); row.append(addv(p, pt, ck))
        ids.append(row)
    for a in range(nv):
        for b in range(nu):
            w = abs(th1 - th0) * 0.2 / 0.27
            quad(ids[a][b], ids[a][b + 1], ids[a + 1][b + 1], ids[a + 1][b], mat, [(b / nu * w, a / nv * 0.5), ((b + 1) / nu * w, a / nv * 0.5), ((b + 1) / nu * w, (a + 1) / nv * 0.5), (b / nu * w, (a + 1) / nv * 0.5)])
    # 边缘往衣身里收一圈（有厚度的口袋边）
    edge = [ids[0][b] for b in range(nu + 1)] + [ids[a][nu] for a in range(1, nv + 1)] + [ids[nv][b] for b in range(nu - 1, -1, -1)] + [ids[a][0] for a in range(nv - 1, 0, -1)]
    inner = []
    for e in edge:
        p = verts[e]; n = (p - Vector((0, CY, p.z))); n.z = 0; n.normalize(); inner.append(addv(p - n * (off + 0.002), pt, ck * 0.7))
    for k in range(len(edge)):
        k2 = (k + 1) % len(edge); quad(edge[k], inner[k], inner[k2], edge[k2], mat)
    return ids
# 门襟（正前方，右片压左片）+ 5 颗纽扣
patch(-0.07, 0.035, HEM + 0.005, ZS[-1] - 0.005, 0.004, 2, 22, 0, 4)
for k in range(5):
    z = 0.62 + k * 0.125
    p, n = surf(-0.017, z, 0.009)
    # 纽扣：8 边形小圆片
    up = Vector((0, 0, 1)); t1 = n.cross(up).normalized(); t2 = n.cross(t1)
    c = addv(p + n * 0.002, 5, 0.35); ring = [addv(p + (t1 * math.cos(a) + t2 * math.sin(a)) * 0.0085, 5, 0.3) for a in [2 * math.pi * q / 8 for q in range(8)]]
    base = [addv(p - n * 0.004 + (t1 * math.cos(a) + t2 * math.sin(a)) * 0.0085, 5, 0.3) for a in [2 * math.pi * q / 8 for q in range(8)]]
    for q in range(8):
        q2 = (q + 1) % 8; faces.append(((c, ring[q2], ring[q]), 2, None)); quad(ring[q], ring[q2], base[q2], base[q], 2)
# 口袋：胸前两个带盖，腰下两个大贴袋带盖
for sd in (-1, 1):
    a0, a1 = (0.32, 0.78) if sd > 0 else (-0.78, -0.32)
    patch(a0, a1, 0.60, 0.74, 0.005, 5, 5, 0, 4, 0.92, bulge=0.006)
    patch(a0 - 0.02, a1 + 0.02, 0.715, 0.76, 0.011, 5, 2, 0, 4, 0.85)
    b0, b1 = (0.30, 0.62) if sd > 0 else (-0.62, -0.30)
    patch(b0, b1, 0.95, 1.04, 0.005, 4, 4, 0, 4, 0.92, bulge=0.004)
    patch(b0 - 0.015, b1 + 0.015, 1.025, 1.058, 0.010, 4, 2, 0, 4, 0.85)

# ---------------------------------------------------------------- 建网格
mesh = bpy.data.meshes.new('eleven_coat')
mesh.from_pydata([v[:] for v in verts], [], [f[0] for f in faces])
mesh.update()
coat = bpy.data.objects.new('eleven_coat', mesh); bpy.context.scene.collection.objects.link(coat)
uvl = mesh.uv_layers.new(name='UVMap')
for pi, poly in enumerate(mesh.polygons):
    poly.material_index = faces[pi][1]
    uv = faces[pi][2]
    for k, li in enumerate(poly.loop_indices):
        if uv: uvl.data[li].uv = uv[k]
        else:
            co = verts[mesh.loops[li].vertex_index]; uvl.data[li].uv = (co.x * 4 + co.y * 2, co.z * 4)
for poly in mesh.polygons: poly.use_smooth = True
print('coat verts', len(verts), 'tris', sum(len(f[0]) - 2 for f in faces))

# ---------------------------------------------------------------- 颜色（湿：肩背、袖子上面、下摆更深）
col = mesh.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
# 顶点 AO：外套 + 身体一起挡光（腋下、袖子贴着衣身、领子下面、口袋边自然变暗）
_bm = bmesh.new(); _bm.from_mesh(mesh); _bm.from_mesh(me); _occ = BVHTree.FromBMesh(_bm); _bm.free()
_dirs = []
for k in range(28):
    zz = 1 - (k + 0.5) / 28; rr = math.sqrt(max(0, 1 - zz * zz)); ph = k * 2.399963
    _dirs.append(Vector((rr * math.cos(ph), rr * math.sin(ph), zz)))
AO = []
for v in mesh.vertices:
    n = v.normal.copy()
    if part[v.index] in (0, 1, 4, 5):   # 衣身网格的法线可能朝里：按离中轴的方向翻到外面
        rad = Vector((v.co.x, v.co.y - CY, 0))
        if rad.length > 1e-4 and n.dot(rad) < 0 and v.co.z < ZS[-1] - 0.02: n = -n
    t = n.to_track_quat('Z', 'Y').to_matrix()
    hit = 0
    for d in _dirs:
        w = t @ d
        h = _occ.ray_cast(v.co + n * 0.004, w, 0.12)
        if h[0] is not None: hit += 1 - h[3] / 0.12 * 0.6
    AO.append(max(0.45, 1 - hit / len(_dirs) * 0.9))
print('AO mean', sum(AO) / len(AO))
def noise(p):
    return (math.sin(p.x * 23 + p.z * 17) * math.sin(p.y * 29 - p.z * 13) + math.sin(p.x * 7 - p.y * 11 + p.z * 31) * 0.6) * 0.5
nrm_up = {}
WET = [0.0] * len(verts)
mesh.calc_loop_triangles() if hasattr(mesh, 'calc_loop_triangles') else None
for v in mesh.vertices:
    i = v.index; p = verts[i]; ck = colk[i]
    n = v.normal
    wet = 0.0
    if n.z > 0.25: wet += min(1, (n.z - 0.25) * 2.2)            # 朝上的面：肩、袖子上面淋得最透
    if p.z < HEM + 0.07 and part[i] == 0: wet += (HEM + 0.07 - p.z) / 0.07 * 0.6   # 下摆吸水
    wet += max(0, noise(p)) * 0.5
    wet = min(1, wet)
    k = ck * (1 - 0.42 * wet) * AO[i]
    col.data[i].color = (k, k, k, 1)
    WET[i] = wet
# 第二套 UV 的 u = 干湿（0 干 / 1 湿）：关卡里拿来压低粗糙度（湿布的微光）；glTF 里是 TEXCOORD_1
wl = mesh.uv_layers.new(name='Wet')
for li, lp in enumerate(mesh.loops): wl.data[li].uv = (WET[lp.vertex_index], 0.0)
fl = mesh.uv_layers.new(name='Fold')
for pi, poly in enumerate(mesh.polygons):
    fuv = faces[pi][3] if len(faces[pi]) > 3 else None
    for k, li in enumerate(poly.loop_indices): fl.data[li].uv = fuv[k] if fuv else FOLD_FLAT
mesh.uv_layers['UVMap'].active = True; mesh.uv_layers['UVMap'].active_render = True

# ---------------------------------------------------------------- 褶皱法线图（agent-d2）
# 高度场按真实尺寸（米）算，再求梯度：R/G = 切线空间法线 xy，B = 褶子里的凹度（关卡里压暗 + 积水更亮）
def fold_map(path, N=1024):
    u = (np.arange(N) + 0.5) / N; v = (np.arange(N) + 0.5) / N
    U, Vv = np.meshgrid(u, v)                       # [row=v, col=u]
    h = np.zeros((N, N)); du_m = np.zeros((N, N)); dv_m = np.zeros((N, N))
    rng = np.random.default_rng(11)
    def lowfreq(k, amp, X, Y, sx, sy):
        out = np.zeros_like(X)
        for _ in range(k):
            fx, fy, ph = rng.uniform(0.5, 1.5) / sx, rng.uniform(0.5, 1.5) / sy, rng.uniform(0, 6.3)
            out += np.sin(X * fx * 6.283 + Y * fy * 6.283 * rng.uniform(-0.4, 0.4) + ph) * np.sin(Y * fy * 6.283 + ph * 1.7)
        return out * amp / k
    # ---- 衣身：x = 绕一圈的弧长（约 1.3 m），y = 高度（下摆 0.5 → 领口 ~1.27 m）
    body = U < FOLD_BODY
    X = U / FOLD_BODY * 1.30; Y = HEM + Vv * 0.77; th = U / FOLD_BODY * 2 * math.pi
    dfront = np.minimum(th, 2 * math.pi - th)
    keep = np.clip((dfront - 0.16) / 0.2, 0, 1)
    # 腰以下：竖向的垂褶，略斜、往下变宽变深
    low = np.clip((0.95 - Y) / 0.4, 0, 1) ** 1.1
    hb = 0.0045 * low * keep * (np.sin(X / 0.065 * 6.283 + np.sin(Y * 9) * 0.8) * 0.6 + np.sin(X / 0.031 * 6.283 + Y * 14 + 1.3) * 0.4)
    # 腋下 → 胸口的斜向拉扯褶（两侧，0.95–1.12 m）
    for c0, sg in ((0.325, 1), (0.975, -1)):      # 左右腋下的弧长位置
        d = X - c0 * 1.30 / 1.30 * 1.0 - 0.0
        band = np.exp(-((Y - 1.04) / 0.07) ** 2) * np.exp(-((X - c0) / 0.12) ** 2)
        hb += 0.0032 * band * np.sin(((X - c0) * sg * 0.7 + (Y - 1.04)) / 0.028 * 6.283)
    # 后腰一排横向的压褶（腰带位置）
    back = np.exp(-((th - math.pi) / 0.9) ** 2)
    # （第一版 0.0022 太规整，背后像一排波纹板：减弱、变窄、每道深浅不一）
    hb += 0.0009 * back * np.exp(-((Y - 0.9) / 0.03) ** 2) * np.sin(Y / 0.026 * 6.283 + np.sin(X * 23) * 1.6) * (0.6 + 0.4 * np.sin(X * 11 + 0.7))
    # 整体的软皱（湿布贴出来的不规则起伏）
    hb += lowfreq(9, 0.0018, X, Y, 0.09, 0.12) + lowfreq(7, 0.0007, X, Y, 0.035, 0.04)
    # ---- 袖子：x = 绕袖一圈（~0.28 m），y = 肩 → 袖口
    for ox, sd in ((FOLD_SL0, 1), (FOLD_SL1, -1)):
        m = (U >= ox) & (U < ox + FOLD_SLW)
        L_ = SLV_L.get(sd, 0.62)
        a = (U - ox) / FOLD_SLW * 2 * math.pi; Xs = (U - ox) / FOLD_SLW * 0.28; S = Vv * L_; f = Vv
        # 肘弯 + 手腕堆叠：绕胳膊的「之」字压缩褶
        el = np.exp(-((f - 0.52) / 0.1) ** 2); wr = np.clip((f - 0.68) / 0.22, 0, 1) * np.clip((0.93 - f) / 0.05, 0, 1)
        zig = np.sin(S / 0.03 * 6.283 + 1.6 * np.sin(a * 2 + sd) + 0.7 * np.sin(a * 3))
        hs = 0.0028 * (el * (0.6 + 0.4 * np.cos(a)) + wr * 0.9) * zig * (0.75 + 0.25 * np.sin(S * 37 + a * 1.3))
        # 上臂：顺着胳膊往下的长褶（袖子坠着）
        hs += 0.0018 * np.clip(1 - abs(f - 0.28) / 0.2, 0, 1) * np.sin(a * 4 + S * 6)
        hs += lowfreq(5, 0.0012, Xs, S, 0.06, 0.1)
        h = np.where(m, hs, h)
        du_m = np.where(m, 0.28 / FOLD_SLW, du_m); dv_m = np.where(m, L_, dv_m)
    h = np.where(body, hb, h)
    du_m = np.where(body, 1.30 / FOLD_BODY, du_m); dv_m = np.where(body, 0.77, dv_m)
    flat = U >= 0.985; h[flat] = 0; du_m[flat] = 1; dv_m[flat] = 1
    # 梯度（每像素多少米）→ 法线
    gy, gx = np.gradient(h)
    sx = gx / (du_m / N + 1e-9); sy = gy / (dv_m / N + 1e-9)
    # 区域交界处的梯度不连续：边上 2 px 置零
    for b in (FOLD_SL0, FOLD_SL1, FOLD_SL1 + FOLD_SLW):
        c = int(b * N); sx[:, max(0, c - 2):c + 2] = 0; sy[:, max(0, c - 2):c + 2] = 0
    nx, ny = -sx, -sy; nz = np.ones_like(nx); ln = np.sqrt(nx * nx + ny * ny + nz * nz); nx /= ln; ny /= ln
    cav = np.clip(0.5 - h / 0.008, 0, 1)            # 凹进去的地方 B 小
    img = np.stack([nx * 0.5 + 0.5, ny * 0.5 + 0.5, 1 - np.clip(-h / 0.006, 0, 1) * 0.85, np.ones_like(nx)], -1)
    im = bpy.data.images.new('eleven_coat_folds', N, N, alpha=False); im.colorspace_settings.name = 'Non-Color'
    im.pixels[:] = img.astype(np.float32).ravel(); im.filepath_raw = path; im.file_format = 'JPEG'
    bpy.context.scene.render.image_settings.quality = 92; im.save()
    print('fold map', path, 'slope max', float(np.abs(sx).max()), float(np.abs(sy).max()))
FOLD_PNG = ROOT + r"\web\assets\models\people\eleven_coat_folds.jpg"
if not NOEXPORT or '--folds' in argv: fold_map(FOLD_PNG)

# ---------------------------------------------------------------- 材质
def tinted(src, dst, tint, contrast=1.0):
    img = bpy.data.images.load(src); w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(-1, 4)
    lum = px[:, :3] @ np.array([0.299, 0.587, 0.114]); m = lum.mean()
    l = np.clip((lum / m - 1) * contrast + 1, 0, 3)
    out = np.empty_like(px); out[:, 3] = 1
    for c in range(3): out[:, c] = np.clip(l * tint[c], 0, 1)
    im2 = bpy.data.images.new(os.path.basename(dst), w, h); im2.pixels[:] = out.ravel(); im2.filepath_raw = dst; im2.file_format = 'JPEG'; im2.save()
    bpy.data.images.remove(img); return im2
os.makedirs(TEX, exist_ok=True)
# 深橄榄绿（sRGB 约 #4a4a32）→ 线性
olive = [0x3e / 255, 0x3c / 255, 0x2a / 255]   # 图像像素是 sRGB 值：旧的深橄榄褐帆布
brown = [0x33 / 255, 0x22 / 255, 0x16 / 255]
im_body = tinted(TEX + r"\caban_Diffuse.jpg", TEX + r"\coat_olive.jpg", olive, 1.25)
im_coll = tinted(TEX + r"\ribbed_corduroy_Diffuse.jpg", TEX + r"\coat_cord.jpg", brown, 1.1)
def make_mat(name, im, nor, rough, rfac):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; P = nt.nodes['Principled BSDF']
    tx = nt.nodes.new('ShaderNodeTexImage'); tx.image = im
    vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'
    mul = nt.nodes.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs[0].default_value = 1.0
    nt.links.new(tx.outputs['Color'], mul.inputs[6]); nt.links.new(vc.outputs['Color'], mul.inputs[7]); nt.links.new(mul.outputs[2], P.inputs['Base Color'])
    tn = nt.nodes.new('ShaderNodeTexImage'); tn.image = bpy.data.images.load(nor); tn.image.colorspace_settings.name = 'Non-Color'
    nm = nt.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value = 1.0
    nt.links.new(tn.outputs['Color'], nm.inputs['Color']); nt.links.new(nm.outputs['Normal'], P.inputs['Normal'])
    tr = nt.nodes.new('ShaderNodeTexImage'); tr.image = bpy.data.images.load(rough); tr.image.colorspace_settings.name = 'Non-Color'
    nt.links.new(tr.outputs['Color'], P.inputs['Roughness'])
    P.inputs['Metallic'].default_value = 0.0
    m.use_backface_culling = False
    return m
M0 = make_mat('coat_canvas', im_body, TEX + r"\caban_nor_gl.jpg", TEX + r"\caban_Rough.jpg", 0.9)
M1 = make_mat('coat_cord', im_coll, TEX + r"\ribbed_corduroy_nor_gl.jpg", TEX + r"\ribbed_corduroy_Rough.jpg", 0.9)
M2 = bpy.data.materials.new('coat_button'); M2.use_nodes = True; M2.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.03, 0.025, 0.02, 1); M2.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = 0.35
for m in (M0, M1, M2): mesh.materials.append(m)

# ---------------------------------------------------------------- 权重
for b in rig.data.bones: coat.vertex_groups.new(name=b.name)
gidx = {g.name.replace('mixamorig:', ''): g.index for g in coat.vertex_groups}
WT = []
for i, p in enumerate(verts):
    pt = part[i]
    tree = bvh_arm if pt in (2, 3) else bvh_torso
    w, loc, nrm, d = near_w(p, tree)
    if pt in (2, 3):
        # 袖子根部（在衣身里面）混一点肩膀 / Spine2
        pre = 'Left' if pt == 2 else 'Right'
        dsh = (p - H(pre + 'Arm')).length
        if dsh < 0.06:
            k = 0.5 * (1 - dsh / 0.06); w = {g: x * (1 - k) for g, x in w.items()}; w[pre + 'Shoulder'] = w.get(pre + 'Shoulder', 0) + k
    WT.append(w)
# 衣身网格上沿圈平滑（下摆不跟着单条腿走），再往 Hips 混
def gsmooth(G, rows, it):
    for _ in range(it):
        new = {}
        for a in rows:
            n = len(G[a])
            for b in range(n):
                acc = {}
                for x, kk in ((G[a][b], 2), (G[a][(b - 1) % n], 1), (G[a][(b + 1) % n], 1)) + (((G[a - 1][b], 1),) if a > 0 else ()) + (((G[a + 1][b], 1),) if a < len(G) - 1 else ()):
                    for g, y in WT[x].items(): acc[g] = acc.get(g, 0) + y * kk
                t = sum(acc.values()); new[G[a][b]] = {g: y / t for g, y in acc.items()}
        for x, w in new.items(): WT[x] = w
skirt_rows = [i for i, z in enumerate(ZS) if z < 0.86]
gsmooth(grid, skirt_rows, 6)
gsmooth(grid, list(range(len(grid))), 2)
for i, row in enumerate(grid):
    z = ZS[i] if i < NROW_T else 2
    k = 0 if z >= 0.86 else min(0.55, (0.86 - z) / 0.3 * 0.55)
    if k > 0:
        for x in row:
            w = {g: y * (1 - k) for g, y in WT[x].items()}; w['Hips'] = w.get('Hips', 0) + k; WT[x] = w
# 口袋、门襟、纽扣：用衣身上最近点的权重
tor_ids = [x for row in grid for x in row]
tor_kd = KDTree(len(tor_ids))
for n_, x in enumerate(tor_ids): tor_kd.insert(verts[x], n_)
tor_kd.balance()
for i in range(len(verts)):
    if part[i] in (4, 5):
        hits = tor_kd.find_n(verts[i], 3); acc = {}; tt = 0
        for co, n_, d in hits:
            kk = 1 / (d + 0.003); tt += kk
            for g, y in WT[tor_ids[n_]].items(): acc[g] = acc.get(g, 0) + y * kk
        WT[i] = {g: y / tt for g, y in acc.items()}
# 领子不跟头转：Head 的权重并进 Neck
for row in grid[NROW_T - 2:]:
    for x in row:
        w = dict(WT[x]); h = sum(y for g, y in w.items() if g.startswith('Head'))
        if h > 0:
            w = {g: y for g, y in w.items() if not g.startswith('Head')}; w['Neck'] = w.get('Neck', 0) + h; WT[x] = w
# 胸口中间那片不跟着锁骨（Shoulder）往里折：靠中线的把 Shoulder 权重并进 Spine2
for i in range(len(verts)):
    if part[i] in (0, 1, 4, 5):
        ax = abs(verts[i].x); k = 1.0 if ax < 0.08 else max(0.0, (0.15 - ax) / 0.07)
        if k > 0:
            w = dict(WT[i]); s = 0
            for g in ('LeftShoulder', 'RightShoulder'):
                if g in w: s += w[g] * k; w[g] *= (1 - k)
            if s > 0: w['Spine2'] = w.get('Spine2', 0) + s; WT[i] = w
# 量一下：胸口（z=1.08）衣服前片离 Spine2 骨头多远（关卡里手要放在这之外）
_sp = H('Spine2'); _fr = min((verts[x] for x in grid[int(np.argmin([abs(z - 1.08) for z in ZS]))]), key=lambda p: p.y)
print('coat front from Spine2 (m):', round(_sp.y - _fr.y, 3), 'half width chest:', round(max(abs(verts[x].x) for x in grid[int(np.argmin([abs(z - 1.08) for z in ZS]))]), 3))
for i, w in enumerate(WT):
    top = sorted(w.items(), key=lambda t: -t[1])[:4]; t = sum(y for _, y in top) or 1
    for g, y in top:
        if g in gidx: coat.vertex_groups[gidx[g]].add([i], y / t, 'REPLACE')
coat.parent = rig
md = coat.modifiers.new('Armature', 'ARMATURE'); md.object = rig

# ---------------------------------------------------------------- 预览
def preview(outdir):
    os.makedirs(outdir, exist_ok=True)
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_WORKBENCH'; sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'TEXTURE'
    sc.display.shading.show_cavity = True
    sc.render.resolution_x = 480; sc.render.resolution_y = 640
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.lens = 50
    tgt = Vector((0, -0.02, 0.92))
    for k, a in enumerate([0, 45, 90, 135, 180, 270]):
        r = math.radians(a); pos = tgt + Vector((math.sin(r) * 2.3, -math.cos(r) * 2.3, 0.15))
        cam.location = pos; cam.rotation_euler = (tgt - pos).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(outdir, f'pv_{k}.png'); bpy.ops.render.render(write_still=True)
if PREVIEW: preview(PREVIEW)

# ---------------------------------------------------------------- 导出
if not NOEXPORT:
    bpy.ops.object.select_all(action='DESELECT'); coat.select_set(True); rig.select_set(True); bpy.context.view_layer.objects.active = coat
    body.hide_set(True)
    bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_skins=True, export_animations=False, export_morph=False,
                              export_yup=True, export_apply=False, export_image_format='JPEG', export_jpeg_quality=86, export_vertex_color='ACTIVE',
                              export_all_vertex_colors=False)
    print('exported', OUT, os.path.getsize(OUT))
