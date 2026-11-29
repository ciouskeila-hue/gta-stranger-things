# tools/blender/add_face.py — 眨眼形态键（blinkL / blinkR），麦克另外换成能转的眼球（新增两根眼骨）
#   blender -b --factory-startup --python tools/blender/add_face.py -- <in.glb> <out.glb> <角色名>
#   在口型（rpm_mouth.py / mike_mouth.py / cut_mouth.py）之后跑：输入就是已经有 jawOpen 的 glb，原来的形态键、骨骼、蒙皮权重都不动
#
#   眨眼的做法：每只眼睛一个球心 c（眼球中心），眼睛周围的皮肤顶点换成以 c 为中心的球坐标（水平角 θ、仰角 φ、半径 ρ），
#     上眼皮那一圈的 φ 往下转到“合缝线”（下眼皮往上三分之一处），下眼皮往上转一点；半径不变，眼皮贴着眼球滑下来，不会戳进眼球
#     眼眶开口（眼皮的边）：有眼球网格的模型（RPM、RenderPeople、换了眼球的麦克）按皮肤开口那圈边量；
#     眼睛画在扫描皮肤上的模型（十一、南希、布伦纳、乔纳森）按 CFG 里量的椭圆，开口里那块画着眼睛的皮压扁成一条线
#   PROBE=<png>：按标准朝向正交拍眼睛那一块（PCX / PCZ 中心，PSCALE 宽度，米），量 CFG 用
import bpy, bmesh, sys, os, math
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
a = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT, NAME = os.path.abspath(a[0]), os.path.abspath(a[1]), a[2]
log = lambda *x: print('AF', *x, flush=True)

def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a))) if b != a else (1.0 if x >= b else 0.0)
    return t * t * (3 - 2 * t)

# kind: rpm = 眼球是单独网格（材质 *_Eye），皮肤是 *_Skin；rp = RenderPeople，一个网格，眼球顶点绑在 eye_l / eye_r 骨上
#       scan = 眼睛画在皮肤上：eyes = [(x, z, 半宽, 上半高, 下半高), ...]（标准朝向，米），r = 眼球半径
#       newEyes = True：剪掉眼睛那块皮，换成独立眼球 + 眼骨（只有麦克）
RPM = dict(kind='rpm', fwd='-y', height=None, span_up=0.0042)   # RPM 的眉毛离眼皮很近：上眼皮只带 4 mm
CFG = {
    'will': RPM, 'lucas': RPM, 'dustin': RPM, 'joyce': RPM, 'hopper': RPM,
    'claudia': dict(kind='rp', fwd='-y', height=None),
    'carla': dict(kind='rp', fwd='-y', height=None),
    'eric': dict(kind='rp', fwd='-y', height=None),
    # 眼睛椭圆（x, z, 半宽, 上半高, 下半高）：PROBE 正交图上量的（tmp 里的 pe_<名>.png），标准朝向，米
    'mike': dict(kind='scan', fwd='-y', height=None, mat='mike_head', mesh=None, r=0.0125, eyeR=0.0125, prefix='mike', newEyes=True, bone='mixamorig:Head', img='JPEG',
                 eyes=[(-0.0146, 1.4105, 0.0134, 0.0050, 0.0050), (0.0456, 1.4105, 0.0134, 0.0050, 0.0050)]),
    'eleven': dict(kind='scan', fwd='-y', height=None, mat='eleven_head', mesh=None, r=0.0115, img='JPEG',
                   newEyes=True, eyeR=0.0115, prefix='eleven', bone='mixamorig:Head',
                   eyes=[(-0.0257, 1.2930, 0.0135, 0.0050, 0.0045), (0.0351, 1.2930, 0.0135, 0.0050, 0.0045)]),
    'nancy': dict(kind='scan', fwd='+x', height=1.68, mat=None, mesh='Mesh_4_22', r=0.012, img='AUTO',
                  newEyes=True, eyeR=0.012, prefix='nancy', bone='mixamorig:Head',
                  eyes=[(-0.0414, 1.5663, 0.0138, 0.0068, 0.0068), (0.0198, 1.5694, 0.0145, 0.0068, 0.0068)]),
    'brenner': dict(kind='scan', fwd='-y', height=1.85, mat=None, mesh=None, r=0.012, img='AUTO',
                    newEyes=True, eyeR=0.012, prefix='brenner', bone='mixamorig:Head',
                    eyes=[(-0.0352, 1.7000, 0.0150, 0.0042, 0.0038), (0.0316, 1.6988, 0.0135, 0.0042, 0.0038)]),
    'mike_real': dict(kind='scan', fwd='-y', height=None, mat=None, mesh=None, r=0.0115, img='AUTO',
                      newEyes=True, eyeR=0.0115, prefix='mike_real', bone='head',
                      eyes=[(-0.0683, 1.3132, 0.0137, 0.0046, 0.0044), (-0.0089, 1.3142, 0.0143, 0.0046, 0.0044)]),
    'hopper_s1': dict(kind='scan', fwd='-y', height=1.88, mat=None, mesh=None, r=0.0078, bone='mixamorig:Head', img='AUTO',
                      newEyes=True, eyeR=0.0078, prefix='hopper_s1',
                      eyes=[(-0.0138, 1.702, 0.0078, 0.0050, 0.0042), (0.0324, 1.702, 0.0078, 0.0050, 0.0042)]),
}
C = dict(CFG[NAME])
if os.environ.get('EYES'):   # EYES="x,z,w,hu,hl;x,z,w,hu,hl"
    C['eyes'] = [tuple(float(v) for v in e.split(',')) for e in os.environ['EYES'].split(';')]
# 上眼皮跟着动的范围：从眼皮边往上 SPAN_UP 米（按眼球半径换成仰角）；RPM 的眼球网格比真眼球大（半径 2 cm），按弧度给会把眉毛也拽下来
SPAN_UP = float(os.environ.get('SPAN_UP', 0.0075))
SPAN_LO = float(os.environ.get('SPAN_LO', 0.0045))
MEET = float(os.environ.get('MEET', 0.3))          # 合缝线在开口高度的哪里（0 = 下眼皮边，1 = 上眼皮边）

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
sc = bpy.context.scene
for o in list(sc.objects):
    if o.type == 'MESH' and o.name.startswith('Icosphere'): bpy.data.objects.remove(o)
arm = next(o for o in sc.objects if o.type == 'ARMATURE')
for o in sc.objects:
    if o.type == 'MESH' and o.data.shape_keys and 'blinkL' in o.data.shape_keys.key_blocks:
        raise SystemExit('AF this model already has blink keys — run on the glb before add_face.py')

# ---------------------------------------------------------------- 标准朝向（同 cut_mouth.py）
tops = [o for o in sc.objects if o.parent is None]
ROT = {'-y': Matrix.Identity(4), '+x': Matrix.Rotation(math.radians(-90), 4, 'Z'), '-x': Matrix.Rotation(math.radians(90), 4, 'Z'), '+y': Matrix.Rotation(math.radians(180), 4, 'Z')}[C['fwd']]
bpy.context.view_layer.update()
S = 1.0; M = ROT
if C['height']:
    dg = bpy.context.evaluated_depsgraph_get(); P = []
    for o in sc.objects:
        if o.type == 'MESH' and len(o.data.vertices) > 200:
            e = o.evaluated_get(dg); m = e.to_mesh(); P += [o.matrix_world @ v.co for v in m.vertices]; e.to_mesh_clear()
    zmin = min(p.z for p in P); S = C['height'] / (max(p.z for p in P) - zmin)
    M = Matrix.Translation((0, 0, -zmin * S)) @ Matrix.Scale(S, 4) @ ROT
E = bpy.data.objects.new('canon', None); sc.collection.objects.link(E); E.matrix_world = M
for o in tops: o.parent = E; o.matrix_parent_inverse = Matrix.Identity(4)
bpy.context.view_layer.update()

def head_bone():
    for n in ('mixamorig:Head', 'head', 'Head'):
        if n in arm.pose.bones: return n
    return next(b.name for b in arm.pose.bones if b.name.lower().endswith('head'))
HB = C.get('bone') or head_bone()
HP = arm.matrix_world @ arm.pose.bones[HB].head
meshes = [o for o in sc.objects if o.type == 'MESH']

# ---------------------------------------------------------------- 脸在哪个网格
if C['kind'] == 'rpm':
    mo = next(o for o in meshes if any(m and m.name.endswith('_Skin') for m in o.data.materials))
elif C.get('mat'):
    mo = next(o for o in meshes if any(m and m.name == C['mat'] for m in o.data.materials))
elif C.get('mesh'):
    mo = next(o for o in meshes if o.name == C['mesh'])
else:
    mo = max((o for o in meshes if o.data.shape_keys and 'jawOpen' in o.data.shape_keys.key_blocks), key=lambda o: len(o.data.vertices))
me = mo.data; MW = mo.matrix_world
W = [MW @ v.co for v in me.vertices]
log('face mesh', mo.name, 'verts', len(W), 'head bone', HB, [round(c, 4) for c in HP], 'scale', round(S, 4))

if os.environ.get('PROBE'):
    sc.render.engine = 'BLENDER_WORKBENCH'; sc.display.shading.light = 'FLAT'; sc.display.shading.color_type = 'TEXTURE'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    SC = float(os.environ.get('PSCALE', 0.12)); PX = 500
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = SC; cam.data.clip_end = 20
    sc.render.resolution_x = sc.render.resolution_y = PX
    cz = float(os.environ['PCZ']); cx = float(os.environ['PCX'])
    cam.location = (cx, -3.0, cz); cam.rotation_euler = (math.pi / 2, 0, 0)
    sc.render.filepath = os.environ['PROBE']; bpy.ops.render.render(write_still=True)
    log('PROBE centre x %.4f z %.4f  %.4f mm/px: x = %.4f + (col - %d) * %.6f ; z = %.4f - (row - %d) * %.6f' % (cx, cz, SC / PX * 1000, cx, PX // 2, SC / PX, cz, PX // 2, SC / PX))
    raise SystemExit(0)

# ---------------------------------------------------------------- 工具：球坐标（脸朝 −y）
def sph(p, c):
    d = p - c; h = math.hypot(d.x, d.y)
    return math.atan2(d.x, -d.y), math.atan2(d.z, h), d.length
def unsph(th, ph, rho, c):
    h = rho * math.cos(ph)
    return c + Vector((h * math.sin(th), -h * math.cos(th), rho * math.sin(ph)))
bm = bmesh.new(); bm.from_mesh(me); bm.transform(MW); bvh = BVHTree.FromBMesh(bm)
used = set(v.index for f in bm.faces for v in f.verts)
ecount = {}
for f in bm.faces:
    for e in f.edges: ecount[e.index] = ecount.get(e.index, 0) + 1
bm.edges.ensure_lookup_table(); bm.verts.ensure_lookup_table()
bnd_v = set(v.index for e in bm.edges if ecount.get(e.index, 0) == 1 for v in e.verts)
# 贴图接缝拆开的重合点不算开口
cellp = {}
for i in bnd_v: cellp.setdefault((round(W[i].x / 5e-5), round(W[i].y / 5e-5), round(W[i].z / 5e-5)), []).append(i)
bnd_v = set(i for ids in cellp.values() if len(ids) == 1 for i in ids)

# ---------------------------------------------------------------- 眼睛：球心 / 半径 / 眼球顶点
eyes = []   # dict(side='L'/'R', c, r, skip=set(眼球顶点), chains)
if C['kind'] == 'rpm':
    for o in meshes:
        if any(m and m.name.endswith('_Eye') for m in o.data.materials):
            P = [o.matrix_world @ v.co for v in o.data.vertices]
            lo = Vector((min(p.x for p in P), min(p.y for p in P), min(p.z for p in P))); hi = Vector((max(p.x for p in P), max(p.y for p in P), max(p.z for p in P)))
            c = (lo + hi) / 2; r = (hi.x - lo.x) / 2
            # 眼球中心用眼骨的位置（RPM 的眼睛网格不只一个球：外面还有一层大一圈的壳，包围盒量出来半径 2 cm）；
            #   半径取眼睛网格顶点到它距离的中位数
            eb_ = [arm.matrix_world @ b.head for b in arm.pose.bones if b.name.split(':')[-1] in ('LeftEye', 'RightEye')]
            if eb_:
                cb = min(eb_, key=lambda q: (q - c).length)
                if (cb - c).length < 0.03:
                    ds = sorted((p - cb).length for p in P)
                    c = cb; r = ds[len(ds) // 2]
            eyes.append(dict(side='L' if c.x > 0 else 'R', c=c, r=r, skip=set(), eobj=o))
elif C['kind'] == 'rp':
    for side, bn in (('L', 'eye_l'), ('R', 'eye_r')):
        g = mo.vertex_groups.get(bn)
        if g is None: continue
        ids = [v.index for v in me.vertices if any(x.group == g.index and x.weight > 0.5 for x in v.groups)]
        P = [W[i] for i in ids]
        lo = Vector((min(p.x for p in P), min(p.y for p in P), min(p.z for p in P))); hi = Vector((max(p.x for p in P), max(p.y for p in P), max(p.z for p in P)))
        c = (lo + hi) / 2; r = (hi.x - lo.x) / 2
        eyes.append(dict(side='L' if c.x > 0 else 'R', c=c, r=r, skip=set(ids), bone=bn))
        log('rp eye', bn, 'verts', len(ids), 'centre', [round(x, 4) for x in c], 'r %.4f' % r)
else:
    if not C['eyes']: raise SystemExit('AF %s: no eye ellipses in CFG (use PROBE + EYES=...)' % NAME)
    R = C['r']; midx = sum(e_[0] for e_ in C['eyes']) / len(C['eyes'])
    for (ex, ez, aw, hu, hl) in C['eyes']:
        # 开口中心的皮肤表面（从前往后打射线），眼球球心在它后面 R（扫描的眼睛表面大致就是眼球的前面）
        hit = bvh.ray_cast(Vector((ex, -1.0, ez)), Vector((0, 1, 0)))
        ys = hit[0].y
        c = Vector((ex, ys + R * float(os.environ.get('CDEPTH', 0.92)), ez))
        eyes.append(dict(side='L' if ex > midx else 'R', c=c, r=R, skip=set(), ell=(ex, ez, aw, hu, hl), ys=ys))
for e in eyes: log('eye %s centre %s r %.4f' % (e['side'], [round(x, 4) for x in e['c']], e['r']))
if len(eyes) != 2: raise SystemExit('AF expected 2 eyes, got %d' % len(eyes))
def bvh_of(verts_faces):
    vs, fs = verts_faces
    return BVHTree.FromPolygons(vs, fs) if fs else None
def make_bvhs():
    # 皮肤（不含眼球顶点）和每只眼球各一个
    global sbvh
    allskip = set().union(*[e['skip'] for e in eyes])
    V = [tuple(p) for p in W]
    sf = [list(f.vertices) for f in me.polygons if not all(v in allskip for v in f.vertices)]
    sbvh = BVHTree.FromPolygons(V, sf)
    for e in eyes:
        if e.get('eobj') is not None:
            o = e['eobj']; P = [tuple(o.matrix_world @ v.co) for v in o.data.vertices]
            e['ebvh'] = BVHTree.FromPolygons(P, [list(f.vertices) for f in o.data.polygons])
        elif e['skip']:
            e['ebvh'] = BVHTree.FromPolygons(V, [list(f.vertices) for f in me.polygons if all(v in e['skip'] for v in f.vertices)])
sbvh = None

# ---------------------------------------------------------------- 麦克：剪掉画着眼睛的那块皮，换成眼球 + 眼骨
newEyeObjs = []
if C.get('newEyes'):
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import face_eyes
    newEyeObjs = face_eyes.build(sc, arm, mo, eyes, W, bvh, C, log)
    # 剪完以后开口那圈边就是眼皮边：按有眼球的模型处理
    me = mo.data; bm.free(); bm = bmesh.new(); bm.from_mesh(me); bm.transform(MW); bvh = BVHTree.FromBMesh(bm)
    bm.edges.ensure_lookup_table()
    used = set(v.index for f in bm.faces for v in f.verts)
    ecount = {}
    for f in bm.faces:
        for e in f.edges: ecount[e.index] = ecount.get(e.index, 0) + 1
    bnd_v = set(v.index for e in bm.edges if ecount.get(e.index, 0) == 1 for v in e.verts)
    cellp = {}
    for i in bnd_v: cellp.setdefault((round(W[i].x / 5e-5), round(W[i].y / 5e-5), round(W[i].z / 5e-5)), []).append(i)
    bnd_v = set(i for ids in cellp.values() if len(ids) == 1 for i in ids)
    for e in eyes: e.pop('ell', None)

# ---------------------------------------------------------------- 眼皮边：上、下两条链（θ → φ）
def chains_by_rays(e):
    # 从眼球外面沿径向往球心打射线：先打到眼球 = 开口里，先打到皮肤 = 眼皮。逐个水平角找上、下眼皮的边
    c, r = e['c'], e['r']; ebvh = e['ebvh']
    def open_at(th, ph):
        # 眼球当成球（c, r）：从外面沿径向打过来，先碰到球 = 开口里；皮肤在球前面 = 眼皮
        #   （RPM 的眼睛网格外面还有一层大一圈的壳，按网格打会把眉毛下面也当成开口）
        u = unsph(th, ph, 1.0, Vector()); o = c + u * (r * 5)
        hs = sbvh.ray_cast(o, -u, r * 5)
        return hs[0] is None or hs[3] > r * 4 - 0.0002
    up, lo = [], []; ths = []
    for k in range(41):
        th = -1.35 + 2.7 * k / 40
        cands = [p for p in (0.0, 0.08, -0.08, 0.16, -0.16, 0.24, -0.24, 0.32, -0.32) if open_at(th, p)]
        if not cands: continue
        ph0 = cands[0]
        ph = ph0
        while ph < 1.3 and open_at(th, ph + 0.01): ph += 0.01
        t = ph + 0.005
        ph = ph0
        while ph > -1.3 and open_at(th, ph - 0.01): ph -= 0.01
        b = ph - 0.005
        up.append((th, t)); lo.append((th, b)); ths.append(th)
    if len(ths) < 3: return None
    return (ths[0] - 0.06, ths[-1] + 0.06, up, lo, len(ths))
def chains_from_hole(e):
    if e.get('ebvh') is not None: return chains_by_rays(e)
    c, r = e['c'], e['r']
    pts = []
    for i in bnd_v:
        if i in e['skip'] or i not in used: continue
        th, ph, rho = sph(W[i], c)
        if rho < r * 1.55 and abs(th) < 1.4 and abs(ph) < 1.0: pts.append((th, ph, i))
    if len(pts) < 8: return None
    a0 = min(pts); a1 = max(pts)
    line = lambda th: a0[1] + (a1[1] - a0[1]) * ((th - a0[0]) / (a1[0] - a0[0]) if a1[0] > a0[0] else 0)
    up = sorted((th, ph) for th, ph, i in pts if ph > line(th)); lo = sorted((th, ph) for th, ph, i in pts if ph <= line(th))
    return (a0[0], a1[0], up, lo, len(pts))
def chains_from_ellipse(e):
    ex, ez, aw, hu, hl = e['ell']; c = e['c']
    up, lo = [], []
    for k in range(25):
        u = -1 + 2 * k / 24; x = ex + aw * u; s = math.sqrt(max(0.0, 1 - u * u))
        for zz, lst in ((ez + hu * s, up), (ez - hl * s, lo)):
            h = bvh.ray_cast(Vector((x, -1.0, zz)), Vector((0, 1, 0)))
            if h[0] is None: continue
            th, ph, rho = sph(h[0], c); lst.append((th, ph))
    up.sort(); lo.sort()
    return (min(up[0][0], lo[0][0]), max(up[-1][0], lo[-1][0]), up, lo, len(up) + len(lo))
def interp(ch, th):
    if th <= ch[0][0]: return ch[0][1]
    for (t0, p0), (t1, p1) in zip(ch, ch[1:]):
        if th <= t1: return p0 + (p1 - p0) * ((th - t0) / (t1 - t0) if t1 > t0 else 0)
    return ch[-1][1]
make_bvhs()
for e in eyes:
    e['ch'] = chains_from_ellipse(e) if 'ell' in e else chains_from_hole(e)
    if not e['ch']: raise SystemExit('AF eye %s: no lid opening found' % e['side'])
    th0, th1, up, lo, n = e['ch']
    mid = (th0 + th1) / 2
    log('eye %s lid opening: %d pts, theta %.2f..%.2f, upper lid at centre %.2f rad, lower %.2f rad (opening %.1f mm)' % (
        e['side'], n, th0, th1, interp(up, mid), interp(lo, mid), (interp(up, mid) - interp(lo, mid)) * e['r'] * 1000))

# ---------------------------------------------------------------- 形态键
if not me.shape_keys: mo.shape_key_add(name='Basis', from_mix=False)
inv = MW.inverted().to_3x3()
EPS = 0.06 if any('ell' in e for e in eyes) else 0.0
for e in eyes:
    key = mo.shape_key_add(name='blink' + e['side'], from_mix=False)
    c, r = e['c'], e['r']; th0, th1, up, lo, _ = e['ch']
    su, sl = float(os.environ.get('SPAN_UP', C.get('span_up', SPAN_UP))) / r, SPAN_LO / r
    n = 0; maxd = 0.0
    for i, p in enumerate(W):
        if i in e['skip']: continue
        th, ph, rho = sph(p, c)
        if rho > r * 2.3 or th < th0 - 0.02 or th > th1 + 0.02: continue
        if -(p.y - c.y) < -r * 0.3: continue   # 眼球后面的不动
        t = interp(up, th); b = interp(lo, th)
        if t - b < 1e-4: continue
        m_ = b + MEET * (t - b)
        # 两个眼角附近渐弱
        wt = smooth(th0 - 0.02, th0 + 0.06, th) * (1 - smooth(th1 - 0.06, th1 + 0.02, th))
        wr = 1 - smooth(r * 1.7, r * 2.3, rho)
        if ph >= t: ph2 = ph - (t - m_) * (1 - EPS) * (1 - smooth(t, t + su, ph))
        elif ph >= m_: ph2 = m_ + (ph - m_) * EPS
        elif ph > b: ph2 = m_ - (m_ - ph) * EPS
        else: ph2 = ph + (m_ - b) * (1 - EPS) * (1 - smooth(b, b - sl, ph))
        ph2 = ph + (ph2 - ph) * wt * wr
        if abs(ph2 - ph) < 1e-5: continue
        q = unsph(th, ph2, rho, c)
        key.data[i].co = me.vertices[i].co + inv @ (q - p); n += 1; maxd = max(maxd, (q - p).length)
    # RenderPeople：眼球顶点和皮肤在同一个网格里，皮肤很粗（3~4 千顶点），眼皮滑下来以后两点之间的面会切进眼球，
    #   眼球从眼皮下面戳出来一个白点（埃里克）。闭眼时眼球顺便缩一点（只在眨眼的那 0.1 秒里，看不出来）
    shr = float(os.environ.get('EYE_SHRINK', C.get('eyeShrink', 0.9 if C['kind'] == 'rp' else 1.0)))
    if shr < 1.0:
        for i in e['skip']:
            key.data[i].co = me.vertices[i].co + inv @ ((c + (W[i] - c) * shr) - W[i])
        log('blink%s: eyeball shrinks to %.2f while closed (%d verts)' % (e['side'], shr, len(e['skip'])))
    log('blink%s: %d verts move, max %.1f mm' % (e['side'], n, maxd * 1000))

# ---------------------------------------------------------------- 摘掉临时的空物体，导出
for o in tops: o.parent = None
bpy.data.objects.remove(E)
bpy.context.view_layer.update()
for o in sc.objects: o.select_set(o.type in ('MESH', 'ARMATURE', 'EMPTY'))
kw = dict(export_image_format=C.get('img', 'AUTO'))
if kw['export_image_format'] == 'JPEG': kw['export_jpeg_quality'] = 90
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_skins=True, export_animations=False,
    export_morph=True, export_morph_normal=True, export_yup=True, export_apply=False, **kw)
log('exported', OUT, round(os.path.getsize(OUT) / 1048576, 2), 'MB')
