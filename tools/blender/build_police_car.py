# tools/blender/build_police_car.py — 霍金斯警局 1978 雪佛兰 K5 Blazer（霍普的警车），纯 Blender 建模，不用外部素材
#   坐标：Blender +x = 驾驶侧（游戏 +x），-y = 车头（游戏 +z），z 向上；单位米
#   导出节点：body（静态整车）/ door（驾驶门，原点在前铰链）/ wheelFD wheelFP wheelRD wheelRP（原点在轮毂）/ wiperA wiperB（原点在转轴）
#   灯的材质名：head / tail / amber / lbRed / lbBlue —— 游戏里按名字换成自己控制亮度的材质
#   用法：blender -b --factory-startup --python build_police_car.py -- out.glb [截图目录]
import bpy, bmesh, math, os, sys, time
from mathutils import Vector, Matrix, Euler

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else os.path.abspath('k5_police.glb')
SHOTS = argv[1] if len(argv) > 1 else ''
# 驾驶侧：-1 = Blender -x = 游戏里的 -x（和现有关卡脚本里的座位、车门、车窗位置一致）
D = int(os.environ.get('DRIVER', -1))
T0 = time.time()
def log(*a): print('PC', *a, '[%.1fs]' % (time.time() - T0), flush=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
SC = bpy.context.scene
def link(o): SC.collection.objects.link(o); return o

# ------------------------------------------------------------------ 材质
def lin(h):
    out = []
    for k in (16, 8, 0):
        x = ((h >> k) & 255) / 255
        out.append(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4)
    return out
M = {}
VARIANT = os.environ.get('VARIANT', 'hawkins')
STATE = VARIANT == 'state'
def mat(name, col, rough=0.5, metal=0.0, emit=None, es=0.0, alpha=1.0, coat=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*lin(col), 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if coat:
        b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = 0.04
    if emit is not None:
        b.inputs['Emission Color'].default_value = (*lin(emit), 1); b.inputs['Emission Strength'].default_value = es
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        for attr, v in (('surface_render_method', 'BLENDED'), ('blend_method', 'BLEND')):
            try: setattr(m, attr, v)
            except Exception: pass
    M[name] = m; return m

mat('paint', 0x1c2a48 if STATE else 0xb39d6c, 0.30, 0.15, coat=1.0)      # 米黄车身
mat('top', 0xf4f3ee, 0.28, 0.05, coat=1.0)        # 白色硬顶
mat('stripe', 0xc8ac52 if STATE else 0x4a2e1a, 0.35, 0.10 if not STATE else 0.5, coat=0.8)     # 棕色腰线 / 车门字
mat('chrome', 0xe8ecee, 0.07, 1.0)
mat('trim', 0x131313, 0.55)
mat('rubber', 0x151515, 0.85)
mat('glass', 0x1b252c, 0.02, 0.0, alpha=0.68)
mat('mirror', 0xd8dde0, 0.02, 1.0)
mat('head', 0xf2f0e8, 0.05, 0.0, emit=0xfff1d6, es=0.0)
mat('tail', 0x6e0505, 0.15, 0.0, emit=0xff1a0a, es=0.0)
mat('amber', 0xb8600a, 0.2, 0.0, emit=0xff8a10, es=0.0)
mat('rev', 0xe6e6e0, 0.1)
mat('lbRed', 0x8a0a0a, 0.12, 0.0, emit=0xff1010, es=0.3, alpha=0.88)
mat('lbBlue', 0x8a0a0a if STATE else 0x0a1a8a, 0.12, 0.0, emit=0xff1010 if STATE else 0x1030ff, es=0.3, alpha=0.88)
mat('interior', 0x3a2a1e, 0.8)
mat('seat', 0x6a4528, 0.5)
mat('dash', 0x241b14, 0.6)
mat('gap', 0x060606, 0.9)
mat('under', 0x1b1b1b, 0.8, 0.2)
mat('rim', 0xb9bdbf, 0.32, 0.9)
mat('gold', 0xc9a13e, 0.25, 1.0)
mat('plate', 0xe9e4cf, 0.45)

# ------------------------------------------------------------------ 几何小工具
def mk(name, bm, mats):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in mats: me.materials.append(m)
    return link(bpy.data.objects.new(name, me))

def apply(o):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    old = o.data; o.modifiers.clear(); o.data = me; bpy.data.meshes.remove(old)

def bevel(o, w, seg=3, ang=40):
    md = o.modifiers.new('bv', 'BEVEL'); md.width = w; md.segments = seg
    md.limit_method = 'ANGLE'; md.angle_limit = math.radians(ang)
    apply(o)

def boolean(o, cutter, op='DIFFERENCE'):
    md = o.modifiers.new('b', 'BOOLEAN'); md.operation = op; md.object = cutter; md.solver = 'EXACT'
    try: md.material_mode = 'TRANSFER'
    except Exception: pass
    apply(o); bpy.data.objects.remove(cutter)

def hull(name, pts, m):
    bm = bmesh.new(); vs = [bm.verts.new(p) for p in pts]
    bmesh.ops.convex_hull(bm, input=vs)
    loose = [v for v in bm.verts if not v.link_faces]
    if loose: bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bmesh.ops.dissolve_limit(bm, angle_limit=math.radians(0.5), verts=bm.verts[:], edges=bm.edges[:])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return mk(name, bm, [m])

def prism_x(name, poly, x0, x1, m):           # 侧面轮廓 (y, z) 沿 x 拉伸
    bm = bmesh.new()
    a = [bm.verts.new((x0, y, z)) for y, z in poly]; b = [bm.verts.new((x1, y, z)) for y, z in poly]
    bm.faces.new(a); bm.faces.new(b[::-1])
    n = len(poly)
    for i in range(n):
        j = (i + 1) % n; bm.faces.new((a[i], b[i], b[j], a[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return mk(name, bm, [m])

def box(name, c, s, m, bev=0.0, seg=2, rot=None, ang=40):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=s, verts=bm.verts[:])
    o = mk(name, bm, [m])
    if bev: bevel(o, bev, seg, ang)
    T = Matrix.Translation(c)
    if rot: T = T @ Euler(rot).to_matrix().to_4x4()
    o.data.transform(T); return o

def cyl(name, a, b, r, m, seg=24, r2=None):    # 从 a 到 b 的圆柱 / 圆台
    a, b = Vector(a), Vector(b); d = b - a
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=d.length)
    R = Vector((0, 0, 1)).rotation_difference(d.normalized()).to_matrix().to_4x4()
    bmesh.ops.transform(bm, matrix=Matrix.Translation((a + b) / 2) @ R, verts=bm.verts[:])
    return mk(name, bm, [m])

def rod(name, a, b, r, m):                     # 方截面的细杆（雨刮、后视镜支架）
    a, b = Vector(a), Vector(b); d = (b - a).normalized()
    u = d.cross(Vector((0, 0, 1)))
    if u.length < 1e-3: u = d.cross(Vector((1, 0, 0)))
    u.normalize(); v = d.cross(u).normalized()
    pts = [p + u * su * r + v * sv * r for p in (a, b) for su in (-1, 1) for sv in (-1, 1)]
    return hull(name, pts, m)

def ring_tube(name, C, U, V, R, r, a0, a1, m, n=48, k=10, closed=False):
    C, U, V = Vector(C), Vector(U).normalized(), Vector(V).normalized(); W = U.cross(V)
    bm = bmesh.new(); rings = []
    cnt = n if closed else n + 1
    for i in range(cnt):
        a = a0 + (a1 - a0) * i / n
        d = U * math.cos(a) + V * math.sin(a); c = C + d * R
        rings.append([bm.verts.new(c + (d * math.cos(t) + W * math.sin(t)) * r) for t in [2 * math.pi * j / k for j in range(k)]])
    for i in range(cnt if closed else cnt - 1):
        i2 = (i + 1) % cnt
        for j in range(k):
            jj = (j + 1) % k
            bm.faces.new((rings[i][j], rings[i][jj], rings[i2][jj], rings[i2][j]))
    if not closed: bm.faces.new(rings[0]); bm.faces.new(rings[-1][::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return mk(name, bm, [m])

def lathe(name, prof, m, steps=48):            # 闭合轮廓 (r, x) 绕 x 轴旋转
    bm = bmesh.new()
    vs = [bm.verts.new((x, 0.0, r)) for r, x in prof]
    es = [bm.edges.new((vs[i], vs[(i + 1) % len(vs)])) for i in range(len(vs))]
    bmesh.ops.spin(bm, geom=vs + es, cent=(0, 0, 0), axis=(1, 0, 0), angle=2 * math.pi, steps=steps, use_merge=True)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return mk(name, bm, [m])

def smooth(o, ang=32):
    me = o.data
    for p in me.polygons: p.use_smooth = True
    try: me.set_sharp_from_angle(angle=math.radians(ang))
    except Exception: pass

def join(objs, name):
    objs = [o for o in objs if o]
    for o in SC.objects: o.select_set(False)
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    with bpy.context.temp_override(active_object=objs[0], object=objs[0], selected_objects=objs, selected_editable_objects=objs):
        bpy.ops.object.join()
    o = objs[0]; o.name = name; o.data.name = name; return o

def set_origin(o, p):
    p = Vector(p); o.data.transform(Matrix.Translation(-p)); o.location = p

FONT = None
for fp in ('C:/Windows/Fonts/arialbd.ttf', 'C:/Windows/Fonts/arial.ttf'):
    if os.path.exists(fp): FONT = bpy.data.fonts.load(fp); break
def text(name, s, size, m, T, ext=0.0012):
    cu = bpy.data.curves.new(name, 'FONT'); cu.body = s; cu.size = size; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.extrude = ext
    if FONT: cu.font = FONT
    tmp = link(bpy.data.objects.new(name, cu))
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(tmp.evaluated_get(dg))
    bpy.data.objects.remove(tmp)
    me.transform(T); me.materials.clear(); me.materials.append(m)
    return link(bpy.data.objects.new(name, me))
def on_side(side, y, z, out=0.0):              # 车身侧面上的平面坐标系：x 轴朝读字方向，z 轴朝外
    R = Matrix((Vector((0, side, 0)), Vector((0, 0, 1)), Vector((side, 0, 0)))).transposed().to_4x4()
    return Matrix.Translation((side * (1.0 + out), y, z)) @ R
def on_end(front, x, y, z):                    # 车头 / 车尾平面
    if front: R = Matrix((Vector((1, 0, 0)), Vector((0, 0, 1)), Vector((0, -1, 0)))).transposed().to_4x4()
    else: R = Matrix((Vector((-1, 0, 0)), Vector((0, 0, 1)), Vector((0, 1, 0)))).transposed().to_4x4()
    return Matrix.Translation((x, y, z)) @ R

def star(name, T, ro, ri, m, th=0.002):
    bm = bmesh.new()
    vs = [bm.verts.new((math.cos(math.pi / 2 + i * math.pi / 5) * (ro if i % 2 == 0 else ri), math.sin(math.pi / 2 + i * math.pi / 5) * (ro if i % 2 == 0 else ri), 0)) for i in range(10)]
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=(0, 0, th), verts=[v for v in r['geom'] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.transform(bm, matrix=T, verts=bm.verts[:])
    return mk(name, bm, [m])
def disc(name, T, r, m, th=0.002, seg=40):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r, depth=th)
    bmesh.ops.transform(bm, matrix=T, verts=bm.verts[:]); return mk(name, bm, [m])

# ------------------------------------------------------------------ 车身尺寸（实车：长 4.70、宽 2.02、高 1.87、轴距 2.69）
YF, YR = -2.33, 2.31
AXF, AXR, WZ, WX = -1.36, 1.34, 0.405, 0.86
def w_out(z): return 0.97 - (z - 1.16) * (0.08 / 0.68)     # 硬顶侧面（略向内收）
def y_ws(z): return -0.74 + (z - 1.16) * (0.46 / 0.68)      # 前挡风玻璃面
def y_rr(z): return 2.29 - (z - 1.16) * (0.04 / 0.68)       # 尾门玻璃面
def hood_z(y): return 1.12 + (y + 2.27) * (0.05 / 1.47)

prof = [(-2.27, 0.50), (YF, 0.60), (YF, 1.03), (-2.27, 1.12), (-0.80, 1.17), (2.27, 1.17), (YR, 1.12), (YR, 0.56), (2.25, 0.50)]
body = prism_x('lower', prof, -1.0, 1.0, M['paint']); bevel(body, 0.035, 3, 30)
gh = hull('gh', [(sx * 0.97, -0.74, 1.16) for sx in (-1, 1)] + [(sx * 0.97, 2.29, 1.16) for sx in (-1, 1)] +
          [(sx * 0.89, -0.28, 1.84) for sx in (-1, 1)] + [(sx * 0.89, 2.25, 1.84) for sx in (-1, 1)], M['top'])
bevel(gh, 0.05, 4, 30)
boolean(body, gh, 'UNION'); log('shell')

# 轮拱：每边单独切，里面是黑色轮罩
for side in (-1, 1):
    for ay in (AXF, AXR):
        boolean(body, cyl('arch', (side * 0.64, ay, WZ), (side * 1.25, ay, WZ), 0.475, M['under'], seg=56))
log('arches')

# 掏空车厢（后排两侧留出轮罩包）
for c, s in ((((-0.66 + 0.82) / 2, (0.56 + 1.12) / 2), (1.86, 1.48, 0.56)),):
    boolean(body, box('in1', (0, c[0], c[1]), s, M['interior']))
boolean(body, box('in2', (0, (0.82 + 2.22) / 2, (0.56 + 1.12) / 2), (1.24, 1.40, 0.56), M['interior']))
boolean(body, box('in3', (0, (0.82 + 2.22) / 2, (0.93 + 1.12) / 2), (1.86, 1.40, 0.19), M['interior']))
boolean(body, hull('in4', [(sx * 0.91, -0.60, 1.08) for sx in (-1, 1)] + [(sx * 0.91, 2.21, 1.08) for sx in (-1, 1)] +
                   [(sx * 0.83, -0.20, 1.78) for sx in (-1, 1)] + [(sx * 0.83, 2.18, 1.78) for sx in (-1, 1)], M['interior']))
log('hollow')

# 车窗开洞（洞边是黑色胶条）
DOORWIN = [(-0.53, 1.24), (0.46, 1.24), (0.46, 1.74), (-0.19, 1.74)]
QUARTER = [(0.70, 1.24), (2.08, 1.24), (2.06, 1.74), (0.70, 1.74)]
def side_cut(poly, side):
    return hull('wcut', [(side * (w_out(z) + dx), y, z) for y, z in poly for dx in (-0.25, 0.25)], M['trim'])
for side in (-1, 1):
    for poly in (DOORWIN, QUARTER): boolean(body, side_cut(poly, side))
boolean(body, hull('ws', [(sx * (w_out(z) - 0.13), y_ws(z) + dn, z) for z in (1.23, 1.77) for sx in (-1, 1) for dn in (-0.25, 0.25)], M['trim']))
boolean(body, hull('rw', [(sx * (w_out(z) - 0.11), y_rr(z) + dn, z) for z in (1.24, 1.76) for sx in (-1, 1) for dn in (-0.25, 0.25)], M['trim']))
log('windows')

# 车门：同一个形状切车身（留 4 mm 缝）+ 和车身求交得到门板，门和车身严丝合缝
def door_prof(g):
    return [(-0.60 - g, 0.52 - g), (0.56 + g, 0.52 - g), (0.56 + g, 1.79 + g), (-0.23 - g, 1.79 + g), (-0.60 - g, 1.24)]
doors = {}
for side in (D, -D):
    src = body.copy(); src.data = body.data.copy(); link(src)
    xs = (0.80, 1.25) if side > 0 else (-1.25, -0.80)
    boolean(body, prism_x('dg', door_prof(0.004), xs[0], xs[1], M['gap']))
    boolean(src, prism_x('de', door_prof(0.0), xs[0], xs[1], M['gap']), 'INTERSECT')
    doors[side] = src
log('doors cut')

# ------------------------------------------------------------------ 玻璃
def grow(poly, g):
    cy = sum(p[0] for p in poly) / len(poly); cz = sum(p[1] for p in poly) / len(poly); out = []
    for y, z in poly:
        dy, dz = y - cy, z - cz; L = math.hypot(dy, dz); out.append((y + dy / L * g * 1.4, z + dz / L * g * 1.4))
    return out
def pane(name, pts):
    bm = bmesh.new(); bm.faces.new([bm.verts.new(p) for p in pts]); return mk(name, bm, [M['glass']])
def side_pane(poly, side):
    return pane('pane', [(side * (w_out(z) - 0.014), y, z) for y, z in grow(poly, 0.014)])
glass_static = [side_pane(QUARTER, s) for s in (-1, 1)] + [side_pane(DOORWIN, -D)]
glass_static.append(pane('wsg', [(sx * (w_out(z) - 0.11), y_ws(z) + 0.014, z) for z, sx in ((1.21, -1), (1.21, 1), (1.79, 1), (1.79, -1))]))
glass_static.append(pane('rwg', [(sx * (w_out(z) - 0.09), y_rr(z) - 0.014, z) for z, sx in ((1.22, -1), (1.22, 1), (1.78, 1), (1.78, -1))]))
door_glass = side_pane(DOORWIN, D)

# ------------------------------------------------------------------ 车头
P = []   # 静态零件
FY = YF - 0.004
P.append(box('grille', (0, FY - 0.006, 0.83), (1.80, 0.02, 0.30), M['gap']))
for z in (0.675, 0.985): P.append(box('gfr', (0, FY - 0.018, z), (1.86, 0.03, 0.03), M['chrome'], 0.008))
for x in (-0.915, 0.915): P.append(box('gfs', (x, FY - 0.018, 0.83), (0.03, 0.03, 0.34), M['chrome'], 0.008))
for z in (0.755, 0.83, 0.905): P.append(box('gh', (0, FY - 0.024, z), (1.20, 0.016, 0.012), M['chrome'], 0.004))
for i in range(7): P.append(box('gv', (-0.54 + i * 0.18, FY - 0.024, 0.83), (0.012, 0.016, 0.30), M['chrome'], 0.004))
for sx in (-1, 1):
    x = sx * 0.76
    P.append(box('hbz', (x, FY - 0.02, 0.85), (0.25, 0.03, 0.25), M['chrome'], 0.03, 3))
    P.append(cyl('hl', (x, FY - 0.03, 0.85), (x, FY - 0.052, 0.85), 0.088, M['head'], seg=32, r2=0.08))
    P.append(ring_tube('hring', (x, FY - 0.04, 0.85), (1, 0, 0), (0, 0, 1), 0.09, 0.009, 0, 2 * math.pi, M['chrome'], n=32, k=8, closed=True))
    P.append(box('park', (x, FY - 0.03, 0.705), (0.18, 0.02, 0.045), M['amber'], 0.006))
P.append(box('bow', (0, FY - 0.04, 0.83), (0.15, 0.012, 0.045), M['gold'], 0.006))
P.append(box('bowc', (0, FY - 0.045, 0.83), (0.05, 0.012, 0.06), M['gold'], 0.006))
P.append(box('bumpF', (0, YF - 0.09, 0.53), (2.08, 0.14, 0.17), M['chrome'], 0.035, 3))
P.append(box('valF', (0, YF - 0.02, 0.43), (1.70, 0.10, 0.08), M['under'], 0.01))
P.append(box('plateF', (0, YF - 0.163, 0.53), (0.30, 0.006, 0.15), M['plate'], 0.004))
P.append(text('ptF', 'IN 4471' if STATE else 'HPD 17', 0.075, M['stripe'], on_end(True, 0, YF - 0.167, 0.53)))
# 发动机盖缝、前围通风格栅、BLAZER 字
for sx in (-1, 1): P.append(rod('hs', (sx * 0.925, -2.25, hood_z(-2.25) + 0.001), (sx * 0.925, -0.81, hood_z(-0.81) + 0.001), 0.0035, M['gap']))
P.append(rod('hs', (-0.925, -2.252, hood_z(-2.252) + 0.001), (0.925, -2.252, hood_z(-2.252) + 0.001), 0.0035, M['gap']))
# 发动机盖中间隆起（K5 的发动机盖不是平板：中间一条宽的鼓包，往车头方向压低）
hb = hull('hoodBulge', [(sx * w, y, hood_z(y) + dz) for y in (-2.20, -0.86) for sx in (-1, 1) for w, dz in ((0.66, -0.012), (0.42, 0.038 if y > -1.5 else 0.022))], M['paint'])
bevel(hb, 0.03, 4, 25); P.append(hb)
P.append(box('cowl', (0, -0.78, 1.173), (1.74, 0.07, 0.008), M['trim']))
for sx in (-1, 1): P.append(text('blz', 'BLAZER', 0.095, M['chrome'], on_side(sx, -1.95 if sx > 0 else -1.95, 1.0, 0.0015) if False else on_side(sx, -1.95, 1.0, 0.0015)))

# ------------------------------------------------------------------ 车尾
RY = YR + 0.004
for sx in (-1, 1):
    x = sx * 0.86
    P.append(box('tbz', (x, RY + 0.006, 0.86), (0.15, 0.014, 0.33), M['chrome'], 0.01))
    P.append(box('tl', (x, RY + 0.014, 0.89), (0.12, 0.016, 0.24), M['tail'], 0.008))
    P.append(box('rev', (x, RY + 0.014, 0.735), (0.12, 0.016, 0.05), M['rev'], 0.006))
for sx in (-1, 1): P.append(rod('tg', (sx * 0.75, RY + 0.001, 0.58), (sx * 0.75, RY + 0.001, 1.15), 0.0035, M['gap']))
P.append(rod('tg', (-0.75, RY + 0.001, 0.58), (0.75, RY + 0.001, 0.58), 0.0035, M['gap']))
P.append(box('tgh', (0, RY + 0.012, 1.08), (0.22, 0.02, 0.035), M['chrome'], 0.008))
P.append(box('bumpR', (0, YR + 0.08, 0.55), (2.06, 0.13, 0.16), M['chrome'], 0.035, 3))
P.append(box('plateR', (0, RY + 0.008, 0.72), (0.30, 0.006, 0.15), M['plate'], 0.004))
P.append(text('ptR', 'IN 4471' if STATE else 'HPD 17', 0.075, M['stripe'], on_end(False, 0, RY + 0.012, 0.72)))

# ------------------------------------------------------------------ 侧面：腰线、镀铬饰条、示宽灯、轮拱胶边、油箱盖、后视镜、聚光灯
def side_strips(side, ys, z0, z1, m, out=0.0025, door_pieces=None):
    for (a, b) in ys:
        o = box('st', (side * (1.0 + out), (a + b) / 2, (z0 + z1) / 2), (0.004, b - a, z1 - z0), m)
        (door_pieces if (door_pieces is not None and a > -0.60 and b < 0.56) else P).append(o)
DOOR_P = []
SEG = [(-2.25, -0.605), (-0.595, 0.555), (0.565, 2.27)]
for side in (-1, 1):
    side_strips(side, SEG, 0.895, 0.965, M['stripe'], door_pieces=DOOR_P if side == D else None)
    side_strips(side, SEG, 1.095, 1.112, M['chrome'], 0.003, door_pieces=DOOR_P if side == D else None)
    P.append(box('smF', (side * 1.003, -1.98, 0.82), (0.006, 0.09, 0.04), M['amber'], 0.004))
    P.append(box('smR', (side * 1.003, 2.12, 0.82), (0.006, 0.09, 0.04), M['tail'], 0.004))
    for ay in (AXF, AXR):
        P.append(ring_tube('lip', (side * 0.996, ay, WZ), (0, 1, 0), (0, 0, 1), 0.478, 0.02, math.radians(13), math.radians(167), M['trim'], n=40, k=8))
P.append(disc('fuel', on_side(1, 2.0, 0.98, 0.002), 0.055, M['chrome']))
def mirror(side):
    out = [rod('marm', (side * 1.0, -0.50, 1.25), (side * 1.13, -0.50, 1.29), 0.012, M['chrome']),
           rod('marm', (side * 1.0, -0.50, 1.40), (side * 1.13, -0.50, 1.36), 0.012, M['chrome']),
           box('mhd', (side * 1.15, -0.50, 1.33), (0.05, 0.15, 0.19), M['chrome'], 0.015, 3),
           box('mgl', (side * 1.15, -0.4235, 1.33), (0.04, 0.002, 0.17), M['mirror'])]
    return out
# 驾驶侧 A 柱聚光灯（警车标配）
P.append(cyl('spot', (D * 1.0, -0.66, 1.30), (D * 1.10, -0.66, 1.30), 0.015, M['chrome'], 10))
P.append(cyl('spotL', (D * 1.12, -0.58, 1.31), (D * 1.12, -0.76, 1.31), 0.075, M['chrome'], 24, 0.085))
P.append(cyl('spotG', (D * 1.12, -0.762, 1.31), (D * 1.12, -0.765, 1.31), 0.072, M['head'], 24))
# 天线
P.append(cyl('ant', (-0.92, -1.05, 1.17), (-0.92, -1.05, 2.05), 0.003, M['chrome'], 6))

# ------------------------------------------------------------------ 车顶警灯（70 年代长条灯：黑底座、红蓝灯罩、中间警笛喇叭）
LB = 0.20
P.append(box('lbBase', (0, LB, 1.885), (1.26, 0.30, 0.07), M['trim'], 0.02, 2))
for sx, m in ((-1, M['lbRed']), (1, M['lbBlue'])):
    P.append(box('lbLens', (sx * 0.36, LB, 1.965), (0.50, 0.26, 0.12), m, 0.055, 4))
    for k in (0.1, 0.36, 0.62): P.append(box('lbRib', (sx * k, LB, 1.965), (0.012, 0.262, 0.122), M['trim'], 0.004))
P.append(box('lbSpk', (0, LB, 1.955), (0.18, 0.2, 0.10), M['chrome'], 0.02, 2))
for sx in (-1, 1):
    for dy in (-0.11, 0.11): P.append(box('lbFoot', (sx * 0.55, LB + dy, 1.848), (0.05, 0.04, 0.03), M['trim']))

# ------------------------------------------------------------------ 底盘
P.append(box('frame', (0, 0, 0.44), (1.30, 4.20, 0.14), M['under']))
for ay in (AXF, AXR):
    P.append(cyl('axle', (-0.74, ay, WZ), (0.74, ay, WZ), 0.045, M['under'], 12))
    P.append(box('diff', (0.12, ay, WZ), (0.26, 0.22, 0.22), M['under'], 0.06, 3))
P.append(cyl('exh', (-0.42, -0.9, 0.36), (-0.42, YR + 0.06, 0.36), 0.028, M['under'], 10))
P.append(cyl('exhT', (-0.42, YR + 0.06, 0.36), (-0.42, YR + 0.10, 0.36), 0.032, M['chrome'], 12))
P.append(box('tank', (0.30, 1.95, 0.40), (0.70, 0.45, 0.20), M['under'], 0.03))

# ------------------------------------------------------------------ 车内
P.append(box('floor', (0, 0.8, 0.565), (1.82, 2.85, 0.01), M['interior']))
P.append(box('dash', (0, -0.50, 1.07), (1.80, 0.28, 0.20), M['dash'], 0.04, 3))
P.append(box('dashTop', (0, -0.56, 1.18), (1.78, 0.20, 0.04), M['dash'], 0.015))
P.append(box('clus', (D * 0.42, -0.355, 1.10), (0.40, 0.03, 0.12), M['gap'], 0.01))
for gx in (D * 0.32, D * 0.52): P.append(ring_tube('gauge', (gx, -0.338, 1.10), (1, 0, 0), (0, 0, 1), 0.04, 0.006, 0, 2 * math.pi, M['chrome'], n=20, k=6, closed=True))
P.append(box('radio', (0, -0.34, 0.96), (0.30, 0.12, 0.10), M['gap'], 0.01))
P.append(box('radioF', (0, -0.279, 0.96), (0.26, 0.004, 0.07), M['amber']))
tilt = math.radians(25); Wv = Vector((0, math.cos(tilt), math.sin(tilt))); Uv = Vector((1, 0, 0)); Vv = Wv.cross(Uv)
SWC = Vector((D * 0.42, -0.22, 1.13))
P.append(ring_tube('swheel', SWC, Uv, Vv, 0.19, 0.016, 0, 2 * math.pi, M['gap'], n=40, k=8, closed=True))
for d in (Uv, -Uv, -Vv): P.append(rod('spoke', SWC, SWC + d * 0.18, 0.012, M['gap']))
P.append(cyl('column', SWC, SWC - Wv * 0.40, 0.03, M['gap'], 12))
for sx in (-1, 1):
    x = sx * 0.43
    P.append(box('seatC', (x, 0.10, 0.80), (0.50, 0.52, 0.14), M['seat'], 0.045, 3))
    P.append(box('seatB', (x, 0.40, 1.12), (0.50, 0.13, 0.62), M['seat'], 0.045, 3, rot=(math.radians(-12), 0, 0)))
    P.append(box('seatH', (x, 0.47, 1.50), (0.26, 0.10, 0.16), M['seat'], 0.04, 3, rot=(math.radians(-12), 0, 0)))
    P.append(box('seatBase', (x, 0.10, 0.66), (0.40, 0.40, 0.18), M['gap']))
P.append(box('benchC', (0, 1.38, 1.01), (1.22, 0.50, 0.13), M['seat'], 0.045, 3))
P.append(box('benchB', (0, 1.66, 1.32), (1.22, 0.12, 0.55), M['seat'], 0.045, 3, rot=(math.radians(-8), 0, 0)))
P.append(box('rvm', (0, -0.27, 1.70), (0.24, 0.03, 0.07), M['gap'], 0.012))
P.append(box('shotgun', (0, 0.48, 1.42), (0.04, 0.03, 0.50), M['gap'], 0.005, rot=(0, math.radians(80), 0)))
log('parts')

# ------------------------------------------------------------------ 驾驶门：门板 + 玻璃 + 腰线 + 门把手 + 后视镜 + 门上的警徽和字
DOOR_P.append(box('handle', (D * 1.006, 0.40, 1.045), (0.012, 0.15, 0.03), M['chrome'], 0.006))
DOOR_P.append(cyl('lock', (D * 1.0, 0.50, 1.045), (D * 1.012, 0.50, 1.045), 0.011, M['chrome'], 12))
DOOR_P += mirror(D)
def door_decal(side, bucket):
    bucket.append(disc('badgeBg', on_side(side, -0.40, 0.71, 0.0015), 0.12, M['stripe']))
    bucket.append(star('badge', on_side(side, -0.40, 0.71, 0.0028), 0.10, 0.04, M['gold']))
    bucket.append(text('dHaw', 'STATE' if STATE else 'HAWKINS', 0.12, M['stripe'], on_side(side, 0.14, 0.80, 0.0015)))
    bucket.append(text('dPol', 'POLICE', 0.17, M['stripe'], on_side(side, 0.14, 0.655, 0.0015)))
door_decal(D, DOOR_P)
door = join([doors[D]] + DOOR_P, 'door')
set_origin(door, (D * 0.995, -0.62, 0.0))
# 驾驶侧车窗玻璃单独一个节点（游戏里摇下车窗 = 把它藏起来），原点同样在铰链
set_origin(door_glass, (D * 0.995, -0.62, 0.0)); door_glass.name = 'doorGlass'; door_glass.data.name = 'doorGlass'
PASS = []; door_decal(-D, PASS); PASS += mirror(-D)
body = join([body, doors[-D]] + glass_static + P + PASS, 'body')
log('joined')

# ------------------------------------------------------------------ 车轮（BF Goodrich 越野胎 + 银色拉力轮毂）
def make_wheel(name, side, center):
    parts = []
    tp = [(0.20, -0.125), (0.30, -0.138), (0.36, -0.136), (0.39, -0.12), (0.402, -0.088), (0.405, 0.0), (0.402, 0.088), (0.39, 0.12), (0.36, 0.136), (0.30, 0.138), (0.20, 0.125)]
    parts.append(lathe('tire', tp, M['rubber'], 64))
    bm = bmesh.new()
    for i in range(44):
        a = 2 * math.pi * i / 44
        for row, xo in ((0, -0.055), (1, 0.055)):
            aa = a + (math.pi / 44 if row else 0)
            r = bmesh.ops.create_cube(bm, size=1.0)['verts']
            bmesh.ops.scale(bm, vec=(0.10, 0.07, 0.018), verts=r)
            bmesh.ops.translate(bm, vec=(xo, 0, 0.407), verts=r)
            bmesh.ops.rotate(bm, verts=r, cent=(0, 0, 0), matrix=Matrix.Rotation(aa, 3, 'X'))
    parts.append(mk('tread', bm, [M['rubber']]))
    rp = [(0.0, 0.03), (0.04, 0.035), (0.06, 0.05), (0.078, 0.045), (0.13, 0.028), (0.165, 0.045), (0.186, 0.08), (0.197, 0.098), (0.203, 0.094), (0.199, 0.06), (0.199, -0.11), (0.19, -0.11), (0.188, 0.035), (0.15, 0.005), (0.0, -0.005)]
    parts.append(lathe('rim', rp, M['rim'], 48))
    parts.append(ring_tube('trimR', (0.092, 0, 0), (0, 1, 0), (0, 0, 1), 0.192, 0.009, 0, 2 * math.pi, M['chrome'], n=48, k=8, closed=True))
    parts.append(cyl('cap', (0.045, 0, 0), (0.068, 0, 0), 0.042, M['chrome'], 24, 0.03))
    for i in range(6):
        a = 2 * math.pi * i / 6
        p = Vector((0.05, math.cos(a) * 0.066, math.sin(a) * 0.066))
        parts.append(cyl('nut', p, p + Vector((0.02, 0, 0)), 0.013, M['chrome'], 6))
        a2 = a + math.pi / 6; q = Vector((0.036, math.cos(a2) * 0.112, math.sin(a2) * 0.112))
        parts.append(box('slot', q, (0.006, 0.045, 0.024), M['gap'], rot=(a2 + math.pi / 2, 0, 0)))
    w = join(parts, name)
    if side < 0:
        w.data.transform(Matrix.Scale(-1, 4, (1, 0, 0)))
        bm = bmesh.new(); bm.from_mesh(w.data); bmesh.ops.reverse_faces(bm, faces=bm.faces[:]); bm.to_mesh(w.data); bm.free()
    w.location = center
    return w
wheels = [make_wheel('wheelFD', 1, (WX, AXF, WZ)), make_wheel('wheelFP', -1, (-WX, AXF, WZ)),
          make_wheel('wheelRD', 1, (WX, AXR, WZ)), make_wheel('wheelRP', -1, (-WX, AXR, WZ))]

# ------------------------------------------------------------------ 雨刮（停在挡风玻璃下沿，指向驾驶侧）
def make_wiper(name, px):
    piv = Vector((px, -0.80, 1.19))
    tipz = 1.255; tip = Vector((px - D * 0.50, y_ws(tipz) - 0.012, tipz))
    parts = [cyl('wpiv', piv - Vector((0, 0, 0.01)), piv + Vector((0, 0, 0.02)), 0.014, M['trim'], 10),
             rod('warm', piv + Vector((0, 0, 0.015)), tip, 0.006, M['trim']),
             rod('wblade', Vector((px - D * 0.06, y_ws(1.245) - 0.01, 1.245)), Vector((px - D * 0.56, y_ws(1.265) - 0.01, 1.265)), 0.008, M['rubber'])]
    w = join(parts, name); set_origin(w, piv); return w
wipers = [make_wiper('wiperA', D * 0.66), make_wiper('wiperB', -D * 0.06)]

CAR = [body, door, door_glass] + wheels + wipers
for o in CAR: smooth(o, 32)
tris = 0
for o in CAR:
    o.data.calc_loop_triangles(); tris += len(o.data.loop_triangles)
xs = [(o.matrix_world @ v.co) for o in CAR for v in o.data.vertices]
log('tris', tris, 'size', [round(max(p[i] for p in xs) - min(p[i] for p in xs), 3) for i in range(3)])

# ------------------------------------------------------------------ 导出
for o in SC.objects: o.select_set(False)
for o in CAR: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_apply=True, export_yup=True)
log('exported', OUT, round(os.path.getsize(OUT) / 1e6, 2), 'MB')

# ------------------------------------------------------------------ 截图（Cycles，天光 + 太阳，沥青地面）
if SHOTS:
    os.makedirs(SHOTS, exist_ok=True)
    SC.render.engine = 'CYCLES'
    SC.cycles.device = 'CPU'; SC.cycles.samples = int(os.environ.get('SPP', 40)); SC.cycles.use_denoising = True
    try: SC.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception: pass
    SC.render.resolution_x, SC.render.resolution_y = 1280, 720
    SC.render.image_settings.file_format = 'JPEG'; SC.render.image_settings.quality = 90
    try: SC.view_settings.view_transform = 'AgX'; SC.view_settings.look = 'AgX - Medium High Contrast'
    except Exception: pass
    wd = bpy.data.worlds.new('w'); SC.world = wd; wd.use_nodes = True; nt = wd.node_tree
    bg = nt.nodes['Background']
    try:
        sky = nt.nodes.new('ShaderNodeTexSky'); sky.sky_type = 'NISHITA'; sky.sun_disc = False
        sky.sun_elevation = math.radians(24); sky.sun_rotation = math.radians(150)
        nt.links.new(sky.outputs['Color'], bg.inputs['Color']); bg.inputs['Strength'].default_value = 0.30
    except Exception as e:
        log('sky fallback', e); bg.inputs['Color'].default_value = (0.5, 0.6, 0.75, 1); bg.inputs['Strength'].default_value = 0.8
    sun = link(bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))); sun.data.energy = 3.2; sun.data.angle = math.radians(2)
    sun.rotation_euler = (math.radians(58), 0, math.radians(150))
    gm = mat('asphalt', 0x2c2c2e, 0.88)
    gnd = box('ground', (0, 0, -0.05), (80, 80, 0.1), gm)
    cam = link(bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))); SC.camera = cam
    tgt = link(bpy.data.objects.new('tgt', None))
    con = cam.constraints.new('TRACK_TO'); con.target = tgt; con.track_axis = 'TRACK_NEGATIVE_Z'; con.up_axis = 'UP_Y'
    def shot(fn, pos, look=(0, 0, 0.9), lens=45):
        cam.location = pos; tgt.location = look; cam.data.lens = lens
        SC.render.filepath = os.path.join(SHOTS, fn); bpy.ops.render.render(write_still=True); log('shot', fn)
    shot('01_前45度.jpg', (4.8, -5.6, 1.55))
    shot('02_后45度.jpg', (-5.0, 5.8, 1.95))
    shot('03_侧面.jpg', (D * 8.8, 0.1, 1.15), (0, 0, 0.95), 50)
    shot('04_车头特写.jpg', (1.3, -4.3, 1.05), (0, -2.3, 0.82), 50)
    door.rotation_euler.z = door_glass.rotation_euler.z = -1.05 * D
    shot('05_开门.jpg', (D * 4.2, -1.6, 1.75), (D * 0.6, 0.1, 1.0), 40)
    door.rotation_euler.z = door_glass.rotation_euler.z = 0
    # 夜景：车灯、尾灯、警灯全开
    bg.inputs['Strength'].default_value = 0.006; sun.hide_render = True
    for n, s in (('head', 30), ('tail', 8), ('amber', 4), ('lbRed', 25), ('lbBlue', 25)):
        M[n].node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value = s
    for sx in (-1, 1):
        sp = link(bpy.data.objects.new('beam', bpy.data.lights.new('beam', 'SPOT'))); sp.data.energy = 600; sp.data.spot_size = math.radians(55); sp.data.spot_blend = 0.6
        sp.location = (sx * 0.76, YF - 0.1, 0.85); sp.rotation_euler = (math.radians(80), 0, math.radians(180))
    for c, x in ((0xff1010, -0.36), (0x1030ff, 0.36)):
        pl = link(bpy.data.objects.new('lb', bpy.data.lights.new('lb', 'POINT'))); pl.data.energy = 120; pl.data.color = lin(c); pl.location = (x, LB, 2.1); pl.data.shadow_soft_size = 0.15
    st = link(bpy.data.objects.new('street', bpy.data.lights.new('street', 'POINT'))); st.data.energy = 900; st.data.color = lin(0xffb466); st.location = (-5, 3, 6)
    shot('06_夜景警灯.jpg', (4.8, -5.6, 1.55))
log('DONE')
