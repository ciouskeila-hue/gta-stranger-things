# tools/blender/import_vehicles.py — 把 Sketchfab 下载的载具整理成游戏用的 glb（统一朝向、真实尺寸、拆出可动部件、改涂装）
#   blender -b --factory-startup --python import_vehicles.py -- <k5|bmx|van> <scene.gltf> <out.glb> [截图目录]
#   k5：env VARIANT=hawkins（霍金斯警局：米黄车身 + 白顶 + 红蓝警灯）| state（州警：深蓝 + 两盏红灯）
#   坐标约定（和 build_police_car.py 一样）：Blender -y = 车头 = 游戏 +z；z 向上；单位米
#   K5 是真实的左舵车：驾驶座在车的左边 = Blender +x = 游戏 +x
#   来源和授权见 web/assets/models/vehicles/LICENSE.txt
import bpy, bmesh, math, os, sys, time
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index('--') + 1:]
MODE, SRC, OUT = argv[0], os.path.abspath(argv[1]), os.path.abspath(argv[2])
SHOTS = argv[3] if len(argv) > 3 else ''
VARIANT = os.environ.get('VARIANT', 'hawkins'); STATE = VARIANT == 'state'
T0 = time.time()
def log(*a): print('IV', *a, '[%.1fs]' % (time.time() - T0), flush=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
SC = bpy.context.scene
def link(o): SC.collection.objects.link(o); return o
bpy.ops.import_scene.gltf(filepath=SRC)

def lin(h):
    out = []
    for k in (16, 8, 0):
        x = ((h >> k) & 255) / 255
        out.append(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4)
    return out
def meshes(): return [o for o in SC.objects if o.type == 'MESH']
def mats_of(o): return [m.name for m in o.data.materials if m]
def verts(o):
    a = np.empty(len(o.data.vertices) * 3, dtype=np.float32); o.data.vertices.foreach_get('co', a); return a.reshape(-1, 3)
def bbox(objs=None):
    objs = [o for o in (objs if objs is not None else meshes()) if len(o.data.vertices)]
    a = np.concatenate([verts(o) for o in objs])
    return Vector(a.min(0).tolist()), Vector(a.max(0).tolist())
def ctr(o): mn, mx = bbox([o]); return (mn + mx) / 2
def size(o): mn, mx = bbox([o]); return mx - mn

# 所有网格的世界变换烘进顶点，去掉父子层级（Sketchfab 的场景层级一层套一层，还带单位缩放）
def flatten():
    for o in meshes():
        mw = o.matrix_world.copy()
        if o.data.users > 1: o.data = o.data.copy()
        o.parent = None
        o.data.transform(mw); o.matrix_world = Matrix.Identity(4)
    for o in [o for o in SC.objects if o.type != 'MESH']: bpy.data.objects.remove(o)
def xform_all(M):
    for o in meshes(): o.data.transform(M)
def place(s):
    mn, mx = bbox(); c = (mn + mx) / 2
    xform_all(Matrix.Scale(s, 4) @ Matrix.Translation(Vector((-c.x, -c.y, -mn.z))))

def join(objs, name):
    objs = [o for o in objs if o]
    if not objs: return None
    for o in SC.objects: o.select_set(False)
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        with bpy.context.temp_override(active_object=objs[0], object=objs[0], selected_objects=objs, selected_editable_objects=objs):
            bpy.ops.object.join()
    o = objs[0]; o.name = name; o.data.name = name; return o
def set_origin(o, p):
    p = Vector(p); o.data.transform(Matrix.Translation(-p)); o.location = o.location + p
def split(o, pred, name):
    c = o.copy(); c.data = o.data.copy(); link(c); c.name = name
    for ob, keep in ((o, False), (c, True)):
        bm = bmesh.new(); bm.from_mesh(ob.data)
        kill = [f for f in bm.faces if bool(pred(f.calc_center_median(), f.normal)) != keep]
        bmesh.ops.delete(bm, geom=kill, context='FACES')
        bm.to_mesh(ob.data); bm.free()
    if not c.data.polygons: bpy.data.objects.remove(c); return None
    return c
def bisect(o, co, no):
    bm = bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=Vector(co), plane_no=Vector(no))
    bm.to_mesh(o.data); bm.free()
def decimate(o, ratio):
    if ratio >= 0.999: return
    md = o.modifiers.new('dec', 'DECIMATE'); md.ratio = ratio; md.use_collapse_triangulate = False
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    old = o.data; o.modifiers.clear(); o.data = me
    if old.users == 0: bpy.data.meshes.remove(old)
_trees = {}
def ray(objs, origin, direction, dist=20.0):
    dg = bpy.context.evaluated_depsgraph_get(); best = None
    for o in objs:
        if o.name not in _trees: _trees[o.name] = (BVHTree.FromObject(o, dg), o.matrix_world.copy())
        t, mw = _trees[o.name]; inv = mw.inverted()
        lo = inv @ Vector(origin); ld = (inv.to_3x3() @ Vector(direction)).normalized()
        h = t.ray_cast(lo, ld, dist)
        if h[0] is not None:
            p = mw @ h[0]; n = (mw.to_3x3() @ h[1]).normalized(); d = (p - Vector(origin)).length
            if best is None or d < best[2]: best = (p, n, d)
    return best

def mat(name, col, rough=0.5, metal=0.0, emit=None, es=0.0, alpha=1.0, coat=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*lin(col), 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if coat: b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = 0.04
    if emit is not None: b.inputs['Emission Color'].default_value = (*lin(emit), 1); b.inputs['Emission Strength'].default_value = es
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        for attr, v in (('surface_render_method', 'BLENDED'), ('blend_method', 'BLEND')):
            try: setattr(m, attr, v)
            except Exception: pass
    return m
def recolor(m, col, rough=None, metal=None, coat=None):
    b = m.node_tree.nodes.get('Principled BSDF')
    if not b: return
    inp = b.inputs['Base Color']
    for l in list(inp.links): m.node_tree.links.remove(l)
    inp.default_value = (*lin(col), 1)
    if rough is not None: b.inputs['Roughness'].default_value = rough
    if metal is not None:
        for l in list(b.inputs['Metallic'].links): m.node_tree.links.remove(l)
        b.inputs['Metallic'].default_value = metal
    if coat is not None: b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = 0.04
def box(name, c, s, m, bev=0.0):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0); bmesh.ops.scale(bm, vec=s, verts=bm.verts[:])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(m)
    o = link(bpy.data.objects.new(name, me))
    if bev:
        md = o.modifiers.new('bv', 'BEVEL'); md.width = bev; md.segments = 3
        dg = bpy.context.evaluated_depsgraph_get(); me2 = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data = me2
    o.data.transform(Matrix.Translation(c)); return o

FONT = None
for fp in ('C:/Windows/Fonts/arialbd.ttf', 'C:/Windows/Fonts/arial.ttf'):
    if os.path.exists(fp): FONT = bpy.data.fonts.load(fp); break
def text(name, s, sz, m, T, ext=0.0015):
    cu = bpy.data.curves.new(name, 'FONT'); cu.body = s; cu.size = sz; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.extrude = ext
    if FONT: cu.font = FONT
    tmp = link(bpy.data.objects.new(name, cu)); dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg)); bpy.data.objects.remove(tmp)
    me.transform(T); me.materials.clear(); me.materials.append(m)
    return link(bpy.data.objects.new(name, me))
def star(name, T, ro, ri, m, th=0.002):
    bm = bmesh.new()
    vs = [bm.verts.new((math.cos(math.pi / 2 + i * math.pi / 5) * (ro if i % 2 == 0 else ri), math.sin(math.pi / 2 + i * math.pi / 5) * (ro if i % 2 == 0 else ri), 0)) for i in range(10)]
    f = bm.faces.new(vs); r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=(0, 0, th), verts=[v for v in r['geom'] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bmesh.ops.transform(bm, matrix=T, verts=bm.verts[:])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(m)
    return link(bpy.data.objects.new(name, me))
def disc(name, T, r, m, th=0.002, seg=40):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=th)
    bmesh.ops.transform(bm, matrix=T, verts=bm.verts[:])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(m)
    return link(bpy.data.objects.new(name, me))
def side_frame(side, p, out=0.003):
    # 车身侧面上的平面：x 轴朝读字方向（从车头往车尾读），z 轴朝车外
    R = Matrix((Vector((0, side, 0)), Vector((0, 0, 1)), Vector((side, 0, 0)))).transposed().to_4x4()
    return Matrix.Translation(Vector(p) + Vector((side * out, 0, 0))) @ R

EXTRA = {}
EXPORT = []

# =====================================================================
#  1978 K5 Blazer（ddiaz-design）→ 霍金斯警车 / 州警车
# =====================================================================
if MODE == 'k5':
    flatten(); mn, mx = bbox(); place(4.69 / (mx.y - mn.y))
    for o in meshes(): o.name = o.name.split(':')[-1][:50]
    # 车轮：每个轮位的轮毂 / 轮辋 / 轮胎合成一个物体，原点在轮心
    groups = {}
    for o in [o for o in meshes() if 'Wheel' in o.name]:
        c = ctr(o); groups.setdefault(('F' if c.y < 0 else 'R') + ('D' if c.x > 0 else 'P'), []).append(o)
    wheels = {}
    for k, objs in groups.items():
        w = join(objs, 'wheel' + k); c = ctr(w); set_origin(w, c); wheels[k] = w
    AXF, AXR = wheels['FD'].location.y, wheels['RD'].location.y; WB = AXR - AXF
    body = [o for o in meshes() if not o.name.startswith('wheel')]
    bmn, bmx = bbox(body); H, HW = bmx.z, bmx.x
    log('k5 size', [round(v, 3) for v in (bmx - bmn)], 'axles', round(AXF, 3), round(AXR, 3), 'wheelbase', round(WB, 3))
    # 车灯：Det_2（带自发光贴图）车头那块 = 大灯，车尾那块 = 尾灯
    for o in body:
        for i, m in enumerate(o.data.materials):
            if m and m.name.startswith('Det_2'):
                nm = m.copy(); nm.name = 'head' if ctr(o).y < 0 else 'tail'; o.data.materials[i] = nm
    # 涂装：两块车漆里位置高的那块当白顶
    paints = {}
    for o in body:
        for m in o.data.materials:
            if m and m.name.startswith('CarPaint'): paints.setdefault(m.name, []).append(ctr(o).z)
    order = sorted(paints, key=lambda n: sum(paints[n]) / len(paints[n]))
    log('paints low→high', order)
    lowC, topC = (0x1c2a48, 0xe2e0d8) if STATE else (0xb39d6c, 0xf4f3ee)
    for i, n in enumerate(order): recolor(bpy.data.materials[n], topC if (i == len(order) - 1 and len(order) > 1) else lowC, rough=0.32, coat=1.0)
    for m in bpy.data.materials:
        if m.name.startswith('windows'): m.name = 'glass'
    # ---- 驾驶门（车左边 = +x）：模型里门和车身是一体的，按车门的位置切开（先沿门缝平面把面切开，切口才整齐）
    Y0, Y1 = AXF + 0.285 * WB, AXF + 0.705 * WB
    ZLO, ZHI = 0.275 * H, 0.955 * H
    XIN = 0.74 * HW
    for o in body:
        for co, no in (((0, Y0, 0), (0, 1, 0)), ((0, Y1, 0), (0, 1, 0)), ((0, 0, ZLO), (0, 0, 1))): bisect(o, co, no)
    inside = lambda c, n: c.x > XIN and Y0 < c.y < Y1 and ZLO < c.z < ZHI
    dglass, dparts = [], []
    for o in list(body):
        if 'glass' in mats_of(o): g = split(o, inside, 'dg'); dglass.append(g)
        else: p = split(o, inside, 'dp'); dparts.append(p)
    door = join(dparts, 'door'); dg = join(dglass, 'doorGlass')
    dmn, dmx = bbox([door]); HX = dmx.x
    # ---- 警用：车顶长条警灯、驾驶侧 A 柱聚光灯、两边车门的警徽 + 字
    roof = ray(body, (0, AXF + 0.56 * WB, 5), (0, 0, -1))
    rz = roof[0].z if roof else H
    trimM = mat('lbBase', 0x131313, 0.55); chromeM = mat('lbChrome', 0xe8ecee, 0.07, 1.0)
    redM = mat('lbRed', 0x8a0a0a, 0.12, 0.0, emit=0xff1010, es=0.3, alpha=0.88)
    bluM = mat('lbBlue', 0x8a0a0a if STATE else 0x0a1a8a, 0.12, 0.0, emit=0xff1010 if STATE else 0x1030ff, es=0.3, alpha=0.88)
    LBY = AXF + 0.56 * WB
    kit = [box('lbBase', (0, LBY, rz + 0.035), (1.26, 0.30, 0.07), trimM, 0.015)]
    for sx, m in ((-1, redM), (1, bluM)):
        kit.append(box('lbLens', (sx * 0.36, LBY, rz + 0.115), (0.50, 0.26, 0.12), m, 0.04))
        for k in (0.1, 0.36, 0.62): kit.append(box('lbRib', (sx * k, LBY, rz + 0.115), (0.012, 0.262, 0.122), trimM))
    kit.append(box('lbSpk', (0, LBY, rz + 0.105), (0.18, 0.2, 0.10), chromeM, 0.015))
    stripeM = mat('decal', 0xc8ac52 if STATE else 0x4a2e1a, 0.35, 0.5 if STATE else 0.1, coat=0.8)
    goldM = mat('gold', 0xc9a13e, 0.25, 1.0)
    # 字和警徽贴在车门白色腰板中间（下沿镀铬饰条和车窗下沿之间），高度按车门实际尺寸算
    ZD = float(os.environ.get('ZDEC', 0.40 * H + 0.30))
    def decals(side, into):
        L_ = Y1 - Y0
        for kind, y, z in (('badge', Y0 + 0.27 * L_, ZD + 0.03), ('top', Y0 + 0.62 * L_, ZD + 0.11), ('bot', Y0 + 0.62 * L_, ZD - 0.05)):
            h = ray(body + [door], (side * 4, y, z), (-side, 0, 0))
            if not h: log('decal miss', side, kind); continue
            T = side_frame(side, (h[0].x, y, z), 0.004)
            if kind == 'badge':
                into.append(disc('badgeBg', T, 0.13, stripeM)); into.append(star('badge', side_frame(side, (h[0].x, y, z), 0.006), 0.11, 0.044, goldM))
            elif kind == 'top': into.append(text('dTop', 'STATE' if STATE else 'HAWKINS', 0.115, stripeM, T))
            else: into.append(text('dBot', 'POLICE', 0.165, stripeM, T))
    dkit = []; decals(1, dkit); decals(-1, kit)
    door = join([door] + dkit, 'door')
    set_origin(door, (HX, Y0, 0)); set_origin(dg, (HX, Y0, 0))
    body = join(body + kit, 'body')
    # 驾驶座：从车顶往下打到座垫
    seatY = (Y0 + Y1) / 2 - 0.01        # 实测：座垫在 y -0.3 ~ 0.0（0.63 m），y 0.1 ~ 0.4 是往后仰的靠背，y < -0.4 是仪表台
    # 座垫顶：在座椅前半段多点往下打，取 1.2 m 以下最高的命中（太高的是座椅靠背顶，太低的是地板）
    hits = []
    for dy in (-0.10, -0.05, 0.0, 0.05):
        for x in (0.32, 0.42, 0.52):
            h = ray([body], (x, seatY + dy, 1.18), (0, 0, -1))
            if h and 0.5 < h[0].z < 0.9: hits.append(h[0].z)
    seatTop = max(hits) if hits else 0.63
    EXTRA.update(driverSide=1, seatL=[0.42, round(seatTop + 0.01, 3), round(-seatY, 3)], doorHinge=[round(HX, 3), 0, round(-Y0, 3)],
                 front=[0, 0.9, round(-bmn.y, 3)], axles=[round(-AXF, 3), round(-AXR, 3)], wheelR=round(size(wheels['FD']).z / 2, 3))
    log('k5 door y', round(Y0, 2), round(Y1, 2), 'hinge x', round(HX, 3), 'seat top', round(seatTop, 3), 'extra', EXTRA)
    EXPORT = [body, door, dg] + list(wheels.values())

# =====================================================================
#  BMX（stealth86）→ 麦克 / 威尔的单车：车架、前叉（连车把和前轮）、后轮、曲柄（连牙盘和脚踏）
# =====================================================================
elif MODE == 'bmx':
    flatten(); xform_all(Matrix.Rotation(math.pi, 4, 'Z'))       # 原模型车头朝 +y：转 180° 让车头朝 -y
    tyres = [o for o in meshes() if any(n.startswith('tyre') for n in mats_of(o))]
    t0 = size(tyres[0]); place(0.51 / t0.z)                         # 20 寸 BMX：轮胎外径 0.51 m
    tyres.sort(key=lambda o: ctr(o).y); AF, AR = ctr(tyres[0]), ctr(tyres[1])   # 前轴（-y）、后轴
    WR = size(tyres[0]).z / 2
    for o in meshes():
        n = len(o.data.polygons)
        if n > 4000: decimate(o, 0.35 if any(x.startswith('tyre') for x in mats_of(o)) else 0.5)
    allm = meshes()
    bbs = [o for o in allm if 'black_body' in mats_of(o)]
    BB = min((ctr(o) for o in allm if any(n.startswith('gear') for n in mats_of(o)) and size(o).z > 0.1), key=lambda c: abs(c.y - (AF.y + AR.y) / 2))
    def d_yz(c, p): return math.hypot(c.y - p.y, c.z - p.z)
    W_F, W_R, CR, FK, FR = [], [], [], [], []
    for o in allm:
        c, s, ms = ctr(o), size(o), mats_of(o)
        mstr = ' '.join(ms)
        if 'stand' in mstr:                                         # 车轴上的脚踏柱（peg）不转：前面的跟车把，后面的跟车架
            (FK if c.y < 0 else FR).append(o); continue
        if s.x < 0.16 and min(d_yz(c, AF), d_yz(c, AR)) < 0.03 and 'chain' not in mstr:
            (W_F if d_yz(c, AF) < d_yz(c, AR) else W_R).append(o); continue
        if any(k in mstr for k in ('pedal', 'gear')) and d_yz(c, BB) < 0.24 and 'chain' not in mstr: CR.append(o); continue
        if 'black_body' in mstr and d_yz(c, BB) < 0.05: CR.append(o); continue
        if c.y < AF.y + 0.24 and c.z > WR * 0.6 and s.y < 0.5 and 'chain' not in mstr: FK.append(o); continue
        FR.append(o)
    seatO = [o for o in allm if any(n.startswith('seat') for n in mats_of(o))]
    seatTop = Vector((0, ctr(seatO[0]).y, bbox(seatO)[1].z)) if seatO else Vector((0, AR.y * 0.5, 0.8))
    bars = [o for o in FK if any(n.startswith('handle') for n in mats_of(o))]
    if bars: bmn_, bmx_ = bbox(bars); barC = (bmn_ + bmx_) / 2
    else: barC = Vector((0, AF.y + 0.2, 0.9))
    for m in bpy.data.materials:
        if m.name.startswith('body_color'): m.name = 'frameColor'
    wf = join(W_F, 'wheelF'); set_origin(wf, AF)
    wr = join(W_R, 'wheelR'); set_origin(wr, AR)
    cr = join(CR, 'crank'); set_origin(cr, BB)
    piv = Vector((0, AF.y + 0.09, AF.z + 0.42))
    fk = join(FK, 'fork'); set_origin(fk, piv)
    fr = join(FR, 'frame')
    EXTRA.update(wheelR=round(WR, 3), seat=[0, round(seatTop.z + 0.02, 3), round(-seatTop.y, 3)], bar=[0, round(barC.z, 3), round(-barC.y, 3)],
                 axleF=[0, round(AF.z, 3), round(-AF.y, 3)], axleR=[0, round(AR.z, 3), round(-AR.y, 3)], bb=[0, round(BB.z, 3), round(-BB.y, 3)])
    log('bmx parts', {k: len(v) for k, v in (('wheelF', W_F), ('wheelR', W_R), ('crank', CR), ('fork', FK), ('frame', FR))}, 'extra', EXTRA)
    EXPORT = [fr, wf, wr, cr, fk]

# =====================================================================
#  GMC Vandura 1976（bunnyuwuj）→ 面包车：减面、拆车轮、车头灯 / 尾灯分开
# =====================================================================
elif MODE == 'van':
    flatten(); place(1.0)
    for o in meshes():
        n = len(o.data.polygons); ms = ' '.join(mats_of(o))
        r = (3500 / n) if 'Wheels' in ms else (16000 / n) if 'Body' in ms else (3500 / n)
        decimate(o, min(1.0, max(0.04, r)))
    wheels = {}
    for o in [o for o in meshes() if 'Wheels' in ' '.join(mats_of(o))]:
        c = ctr(o); k = ('F' if c.y < 0 else 'R') + ('D' if c.x > 0 else 'P'); o.name = 'wheel' + k; set_origin(o, c); wheels[k] = o
    lights = [o for o in meshes() if 'Lights' in ' '.join(mats_of(o))]
    headM = mat('head', 0xf0eee6, 0.08, 0.0, emit=0xfff2dc, es=0.0); tailM = mat('tail', 0x6e0505, 0.15, 0.0, emit=0xff1a0a, es=0.0)
    for o in lights:
        f = split(o, lambda c, n: c.y < 0, 'headL'); f.data.materials.clear(); f.data.materials.append(headM)
        o.data.materials.clear(); o.data.materials.append(tailM)
    for m in bpy.data.materials:
        if m.name.startswith('Windows'): m.name = 'glass'
    body = join([o for o in meshes() if not o.name.startswith('wheel')], 'body')
    mn, mx = bbox([body])
    EXTRA.update(front=[0, 1.0, round(-mn.y, 3)])
    EXPORT = [body] + list(wheels.values())

# ---------------------------------------------------------------- 统计 + 导出（节点属性写进 glTF extras：游戏里从 scene.userData 读）
tris = 0
for o in EXPORT:
    o.data.calc_loop_triangles(); tris += len(o.data.loop_triangles)
mn, mx = bbox(EXPORT)
log('export tris', tris, 'size', [round(v, 3) for v in (mx - mn)])
root = link(bpy.data.objects.new('vehicle', None))
for k, v in EXTRA.items(): root[k] = v
for o in EXPORT: o.parent = root
for o in SC.objects: o.select_set(False)
root.select_set(True)
for o in EXPORT: o.select_set(True)
os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_extras=True, export_image_format='AUTO')
log('exported', OUT, round(os.path.getsize(OUT) / 1e6, 2), 'MB')

# ---------------------------------------------------------------- 截图
if SHOTS:
    os.makedirs(SHOTS, exist_ok=True)
    SC.render.engine = 'CYCLES'; SC.cycles.device = 'CPU'; SC.cycles.samples = int(os.environ.get('SPP', 20)); SC.cycles.use_denoising = True
    SC.render.resolution_x, SC.render.resolution_y = 1280, 720
    SC.render.image_settings.file_format = 'JPEG'; SC.render.image_settings.quality = 90
    try: SC.view_settings.view_transform = 'AgX'; SC.view_settings.look = 'AgX - Medium High Contrast'
    except Exception: pass
    wd = bpy.data.worlds.new('w'); SC.world = wd; wd.use_nodes = True; nt = wd.node_tree; bg = nt.nodes['Background']
    try:
        sky = nt.nodes.new('ShaderNodeTexSky'); sky.sky_type = 'NISHITA'; sky.sun_disc = False; sky.sun_elevation = math.radians(24); sky.sun_rotation = math.radians(150)
        nt.links.new(sky.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = 0.30
    except Exception: bg.inputs['Color'].default_value = (0.5, 0.6, 0.75, 1); bg.inputs['Strength'].default_value = 0.8
    sun = link(bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))); sun.data.energy = 3.2; sun.data.angle = math.radians(2)
    sun.rotation_euler = (math.radians(58), 0, math.radians(150))
    box('ground', (0, 0, -0.05), (80, 80, 0.1), mat('asphalt', 0x2c2c2e, 0.88))
    cam = link(bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))); SC.camera = cam
    tgt = link(bpy.data.objects.new('tgt', None))
    con = cam.constraints.new('TRACK_TO'); con.target = tgt; con.track_axis = 'TRACK_NEGATIVE_Z'; con.up_axis = 'UP_Y'
    def shot(fn, pos, look, lens=45):
        cam.location = pos; tgt.location = look; cam.data.lens = lens
        SC.render.filepath = os.path.join(SHOTS, fn); bpy.ops.render.render(write_still=True); log('shot', fn)
    if MODE == 'bmx':
        shot('01_侧面.jpg', (3.2, 0.0, 0.75), (0, 0, 0.5), 50)
        shot('02_前45度.jpg', (1.6, -2.2, 1.1), (0, 0, 0.5), 45)
    else:
        L_ = mx.y - mn.y
        shot('01_前45度.jpg', (4.8, -5.6, 1.55), (0, 0, 0.9))
        shot('02_后45度.jpg', (-5.0, 5.8, 1.95), (0, 0, 0.9))
        shot('03_驾驶侧.jpg', (8.8, 0.1, 1.15), (0, 0, 0.95), 50)
        shot('04_车头.jpg', (1.0, -6.0, 1.2), (0, -L_ / 2, 0.85), 50)
        if MODE == 'k5':
            d = bpy.data.objects.get('door'); g = bpy.data.objects.get('doorGlass')
            for o in (d, g):
                if o: o.rotation_euler.z = 1.05
            shot('05_开门.jpg', (4.2, -1.6, 1.75), (0.6, 0.1, 1.0), 40)
log('DONE')
