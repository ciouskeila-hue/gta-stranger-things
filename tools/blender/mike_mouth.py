# tools/blender/mike_mouth.py — 给麦克（mike_mh.glb：MakeHuman 身体 + Tripo 扫描头，整块网格）补上嘴：
#   1 沿嘴缝把脸剪开（顺着现有的网格边找一条贴着嘴缝的路径，split，两个嘴角不剪 —— 不加新面，原来的法线逐角保留）
#   2 嘴里加上下两排牙（mike_Teeth）和口腔（mike_Mouth），全部绑在 mixamorig:Head 上，权重 1
#   3 形态键 jawOpen / mouthWide / mouthRound（和 rpm_mouth.py 同一套名字，web/lipsync.js 直接用）
#   骨骼、原有顶点的蒙皮权重都不动
#   blender -b --factory-startup --python tools/blender/mike_mouth.py -- <mike_mh.glb> <out.glb>
import bpy, bmesh, sys, os, math, heapq
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
a = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = os.path.abspath(a[0]), os.path.abspath(a[1])
JAW_DEG = float(os.environ.get('JAW_DEG', 17))
# 露牙（米，jawOpen = 1 时）：上唇抬起、下唇比下巴多翻下去、上排牙往下垂（和 rpm_mouth.py 同一个办法）
LIFT = float(os.environ.get('LIFT', 0.0042))
LL_DROP = float(os.environ.get('LL_DROP', 0.0035))
UT_DROP = float(os.environ.get('UT_DROP', 0.002))
log = lambda *x: print('MM', *x, flush=True)

def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a))) if b != a else (1.0 if x >= b else 0.0)
    return t * t * (3 - 2 * t)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
sc = bpy.context.scene
for o in list(sc.objects):
    if o.type == 'MESH' and o.name.startswith('Icosphere'): bpy.data.objects.remove(o)
arm = next(o for o in sc.objects if o.type == 'ARMATURE')
mo = next(o for o in sc.objects if o.type == 'MESH' and any(m and m.name == 'mike_head' for m in o.data.materials))
me = mo.data; MW = mo.matrix_world; N3 = MW.to_3x3()
if me.shape_keys and 'jawOpen' in me.shape_keys.key_blocks:
    raise SystemExit('MM this model already has a mouth (jawOpen) — run on the original mike_mh.glb (git show <commit>:web/assets/models/people/mike_mh.glb)')
HI = [i for i, m in enumerate(me.materials) if m and m.name == 'mike_head'][0]
W = [MW @ v.co for v in me.vertices]
VN = [(N3 @ v.normal).normalized() for v in me.vertices]
head_v = set()
for p in me.polygons:
    if p.material_index == HI: head_v.update(p.vertices)
log('mesh', mo.name, 'verts', len(W), 'head verts', len(head_v))

# ---------------------------------------------------------------- 1) 嘴的位置：中线 x、嘴唇最前面 y、嘴缝 z（贴图上嘴唇之间最暗的那条线）、嘴宽（嘴唇红色的范围）
img = None
for n in me.materials[HI].node_tree.nodes:
    if n.type == 'TEX_IMAGE' and n.image: img = n.image; break
PX = list(img.pixels); IW, IH = img.size
uvl = me.uv_layers.active.data
vuv = {}
for p in me.polygons:
    if p.material_index != HI: continue
    for li, vi in zip(p.loop_indices, p.vertices): vuv[vi] = uvl[li].uv
def col(vi):
    u, v = vuv[vi]; x = int((u % 1) * IW) % IW; y = int((v % 1) * IH) % IH; o4 = (y * IW + x) * 4
    return PX[o4:o4 + 3]
band = [i for i in head_v if 1.335 < W[i].z < 1.368 and VN[i].y < -0.5]
ymin = min(W[i].y for i in band)
fr = [i for i in band if W[i].y < ymin + 0.0015]
cx0 = sum(W[i].x for i in fr) / len(fr)
lipFront = ymin
# 中线上前表面的颜色剖面
rows = {}
for i in band:
    if abs(W[i].x - cx0) > 0.0025 or i not in vuv: continue
    k = round(W[i].z / 0.001)
    rows.setdefault(k, []).append(i)
prof = []
for k in sorted(rows):
    ids = rows[k]; yf = min(W[i].y for i in ids); ids = [i for i in ids if W[i].y < yf + 0.004]
    cs = [col(i) for i in ids]; r = sum(c[0] for c in cs) / len(cs); g = sum(c[1] for c in cs) / len(cs); b = sum(c[2] for c in cs) / len(cs)
    prof.append((k * 0.001, yf, 0.3 * r + 0.59 * g + 0.11 * b, r - (g + b) / 2))
for z, yf, lum, red in prof: log('  prof z %.3f  front y %.4f  lum %.3f  red %.3f' % (z, yf, lum, red))
cand = [p for p in prof if 1.343 < p[0] < 1.362]
Lz = min(cand, key=lambda p: p[2])[0] if cand else 1.352
# 嘴宽：嘴缝上下 2.5 mm 那一层，前表面，红度高出脸颊的范围
seam = [i for i in head_v if abs(W[i].z - Lz) < 0.0025 and VN[i].y < -0.2 and i in vuv]
skin_red = sorted(col(i)[0] - (col(i)[1] + col(i)[2]) / 2 for i in seam if abs(W[i].x - cx0) > 0.035)
base = skin_red[len(skin_red) // 2] if skin_red else 0.18
reds = [(W[i].x - cx0) for i in seam if col(i)[0] - (col(i)[1] + col(i)[2]) / 2 > base + 0.06 and abs(W[i].x - cx0) < 0.035]
# 红色范围量出来的嘴宽合理（18–25 mm）才用，否则用正交正面图上读出来的（嘴角在 x −4 mm 和 +40 mm：中心 18 mm、半宽 22 mm）
m_half = (max(reds) - min(reds)) / 2 if len(reds) > 4 else 0
if 0.018 <= m_half <= 0.025: half = m_half; cx0 += (max(reds) + min(reds)) / 2
else: log('MOUTH red extent %.4f implausible -> using ortho-photo values' % m_half); half = 0.022; cx0 = 0.018
half = float(os.environ.get('HALF', half)); cx0 = float(os.environ.get('CX', cx0))
log('MOUTH centre x %.4f  lip front y %.4f  seam z %.4f  half width %.4f  (lip red samples %d, skin red %.3f)' % (cx0, lipFront, Lz, half, len(reds), base))
inY = lipFront + 0.028                                  # 嘴里面（相当于 rpm_mouth 的牙齿中心）
piv = Vector((cx0, lipFront + 0.08, Lz + 0.025))        # 颞颌关节
chinZ = min(W[i].z for i in head_v if abs(W[i].x - cx0) < 0.01 and W[i].y < lipFront + 0.03)
log('MOUTH pivot %s  chin z %.4f' % ([round(c, 4) for c in piv], chinZ))

# ---------------------------------------------------------------- 2) 沿嘴缝剪开
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table(); bm.edges.ensure_lookup_table()
cn = [tuple(c.vector) for c in me.corner_normals]       # 逐角法线（脖子接缝那几圈是手调过的），剪完原样写回
# 贴图接缝：glTF 导进来同一个位置有两个不相连的顶点 —— 找路径时把它们当成连着的（代价 0）
weld = {}
cell = {}
for i in head_v:
    p = W[i]
    if abs(p.x - cx0) < half + 0.01 and abs(p.z - Lz) < 0.02: cell.setdefault((round(p.x / 5e-5), round(p.y / 5e-5), round(p.z / 5e-5)), []).append(i)
for ids in cell.values():
    for i in ids: weld[i] = [j for j in ids if j != i]
log('MOUTH uv-seam duplicates near mouth:', sum(1 for v in weld.values() if v))
def find_path(bandz, ny):
    def node_ok(i):
        p = W[i]
        return i in head_v and abs(p.x - cx0) < half + 0.004 and abs(p.z - Lz) < bandz and VN[i].y < ny and p.y < lipFront + 0.03
    nodes = [i for i in range(len(W)) if node_ok(i)]
    near = lambda x: min(nodes, key=lambda i: (W[i].x - x) ** 2 + (W[i].z - Lz) ** 2 * 4.0)
    s0, s1 = near(cx0 - half), near(cx0 + half)
    dist = {s0: 0.0}; prev = {}; pq = [(0.0, s0)]
    while pq:
        d, i = heapq.heappop(pq)
        if i == s1: break
        if d > dist.get(i, 1e9): continue
        for e in bm.verts[i].link_edges:
            j = e.other_vert(bm.verts[i]).index
            if not node_ok(j): continue
            zm = (W[i].z + W[j].z) / 2
            c = (W[i] - W[j]).length * (1 + ((zm - Lz) / 0.0006) ** 2)
            if d + c < dist.get(j, 1e9): dist[j] = d + c; prev[j] = i; heapq.heappush(pq, (d + c, j))
        for j in weld.get(i, []):
            if node_ok(j) and d < dist.get(j, 1e9): dist[j] = d; prev[j] = i; heapq.heappush(pq, (d, j))
    xs = [W[i].x - cx0 for i in dist]
    log('MOUTH path try band %.3f ny %.2f: %d nodes, reached %d, x %.4f..%.4f, s0 x %.4f s1 x %.4f, done %s' % (bandz, ny, len(nodes), len(dist), min(xs), max(xs), W[s0].x - cx0, W[s1].x - cx0, s1 in prev))
    return (s0, s1, prev) if s1 in prev else None
for bz, ny in ((0.007, -0.25), (0.01, 0.0), (0.014, 0.4)):
    r = find_path(bz, ny)
    if r: break
s0, s1, prev = r
path = [s1]
while path[-1] != s0: path.append(prev[path[-1]])
path.reverse()
pe = [e for e in (bm.edges.get((bm.verts[path[k]], bm.verts[path[k + 1]])) for k in range(len(path) - 1)) if e]
zs = [W[i].z for i in path]
PX_ = [W[i].x for i in path]
mono = all(PX_[k + 1] >= PX_[k] - 1e-6 for k in range(len(PX_) - 1))
log('MOUTH seam path: %d edges (%d verts incl. uv-seam pairs), z %.4f..%.4f, x %.4f..%.4f, monotonic in x: %s' % (len(pe), len(path), min(zs), max(zs), PX_[0], PX_[-1], mono))
# 剪口在正面图上的折线 z(x)：后面按面在折线上面还是下面分上下唇
pts = sorted({(round(W[i].x, 6), W[i].z) for i in path})
def path_z(x):
    if x <= pts[0][0]: return pts[0][1]
    for (x0, z0), (x1, z1) in zip(pts, pts[1:]):
        if x <= x1: return z0 + (z1 - z0) * ((x - x0) / (x1 - x0) if x1 > x0 else 0)
    return pts[-1][1]
nv0 = len(bm.verts)
# 路径上的顶点都要分开（贴图接缝上的那几个顶点只连着一条剪开的边，不点名的话不会被分开，嘴缝中间会粘住一个点）；两个嘴角不分
sv = [bm.verts[i] for i in path if i not in (s0, s1)]
bmesh.ops.split_edges(bm, edges=pe, verts=sv, use_verts=True)
bm.to_mesh(me); bm.free(); me.update()
if len(cn) == len(me.loops): me.normals_split_custom_set(cn)
else: log('WARN corner count changed', len(cn), len(me.loops))
log('MOUTH split: %d new verts (seam kept closed at both corners)' % (len(me.vertices) - nv0))

# ---------------------------------------------------------------- 3) 牙齿和口腔
def matl(name, rgb, rough):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough; m.diffuse_color = (*rgb, 1)   # 视图里的颜色（检查渲染用），导出用的是上面那个
    return m
def skin_to_head(o):
    o.parent = arm; o.matrix_parent_inverse = arm.matrix_world.inverted()
    g = o.vertex_groups.new(name='mixamorig:Head'); g.add(list(range(len(o.data.vertices))), 1.0, 'REPLACE')
    md = o.modifiers.new('Armature', 'ARMATURE'); md.object = arm
def arc_band(bm, R, cy, z0, z1, th, a0=-1.15, a1=1.15, seg=28):
    rings = []
    for k in range(seg + 1):
        t = a0 + (a1 - a0) * k / seg
        ring = []
        for r, z in ((R, z0), (R, z1), (R - th, z1), (R - th, z0)):
            ring.append(bm.verts.new((cx0 + math.sin(t) * r, cy - math.cos(t) * r, z)))
        rings.append(ring)
    for k in range(seg):
        A, B = rings[k], rings[k + 1]
        for q in range(4): bm.faces.new((A[q], B[q], B[(q + 1) % 4], A[(q + 1) % 4]))
    bm.faces.new(tuple(reversed(rings[0]))); bm.faces.new(tuple(rings[-1]))
hb = bmesh.new(); hb.from_mesh(me); hb.transform(MW); bvh = BVHTree.FromBMesh(hb)
fwd = Vector((0, -1, 0))
def inside(p, gap=0.0015):
    # 往前打射线：先碰到脸皮的“背面”（说明点在头里面），而且离脸皮至少 gap
    hit = bvh.ray_cast(p, fwd)
    return hit[0] is not None and hit[1].dot(fwd) > 0 and hit[3] >= gap
# 牙：整排一起往后挪到全在脸皮后面（原来一个顶点一个顶点往里推，牙被推歪成一块块不规则的白片）；嘴角那头还穿出来就把弧收短
R = half * 0.86
def build_teeth(ty, a1):
    tb = bmesh.new()
    arc_band(tb, R, ty, Lz - 0.0010, Lz + 0.0080, 0.0026, -a1, a1)                     # 上排（原来 Lz−0.6…+7.2 mm，张嘴时露出来的太少）
    arc_band(tb, R - 0.0012, ty, Lz - 0.0068, Lz - 0.0002, 0.0024, -a1 + 0.08, a1 - 0.08)  # 下排（稍往里、稍短）
    bmesh.ops.recalc_face_normals(tb, faces=tb.faces)
    return tb
ty = lipFront + 0.0045 + R; a1 = 1.15
for it in range(40):
    tb = build_teeth(ty, a1)
    bad = [v.co for v in tb.verts if not inside(v.co)]
    if not bad: break
    cen = [p for p in bad if abs(p.x - cx0) < R * 0.6]
    if cen: ty += 0.0005
    else: a1 -= 0.04
    tb.free()
log('MOUTH teeth: arc front %.1f mm behind lip front, half-angle %.2f rad, %d tries' % ((ty - R - lipFront) * 1000, a1, it + 1))
tm = bpy.data.meshes.new('mike_teeth'); tb.to_mesh(tm); tb.free()
# 牙齿颜色：嘴里背光，原来 0.86 + 亮面在游戏里像一条发光的白线；0.6 又太暗（游戏里张嘴看着是灰黄的一条），取中间
teeth = bpy.data.objects.new('mike_teeth', tm); sc.collection.objects.link(teeth); tm.materials.append(matl('mike_Teeth', (0.62, 0.58, 0.5), 0.55))
# 口腔：一个包住牙的“口袋”，法线朝里、单面 —— 从外面看到的都是它的背面（不画），只有隔着张开的嘴才看得到里面那层暗红
#   所以它穿出脸皮也看不见，不用往里推（原来是朝外的实心球，有的地方挡在牙前面）
bm_ = bmesh.new(); bmesh.ops.create_uvsphere(bm_, u_segments=24, v_segments=14, radius=1.0)
cav = Vector((cx0, ty - R + 0.019, Lz - 0.002)); rad = Vector((half * 1.05, 0.024, 0.017))
for v in bm_.verts: v.co = Vector((cav.x + v.co.x * rad.x, cav.y + v.co.y * rad.y, cav.z + v.co.z * rad.z))
bmesh.ops.reverse_faces(bm_, faces=bm_.faces)
mm_ = bpy.data.meshes.new('mike_mouth'); bm_.to_mesh(mm_); bm_.free()
mouth = bpy.data.objects.new('mike_mouth', mm_); sc.collection.objects.link(mouth)
mmat = matl('mike_Mouth', (0.32, 0.085, 0.08), 0.6); mmat.use_backface_culling = True; mm_.materials.append(mmat)
hb.free()
for o in (teeth, mouth):
    for p in o.data.polygons: p.use_smooth = True   # 平滑着色：口腔原来一格一格的方块很显眼
    skin_to_head(o)

# ---------------------------------------------------------------- 4) 形态键
Rj = Matrix.Rotation(math.radians(JAW_DEG), 3, 'X')
def front(p): return p.y < inY - 0.002 and abs(p.x - cx0) < half * 0.9 and Lz - 0.03 < p.z < Lz + 0.014
def lower_mask(o):
    m_ = o.data; Wo = [o.matrix_world @ v.co for v in m_.vertices]
    # 每个面：中心在剪口折线下面 = 下唇。顶点的“下唇程度” = 它所在的面里下唇面的比例（剪开的那排顶点，上边一份全是上唇面、下边一份全是下唇面）
    lo_n = [0] * len(Wo); all_n = [0] * len(Wo)
    for p in m_.polygons:
        c = sum((Wo[v] for v in p.vertices), Vector()) / len(p.vertices)
        low = c.z < path_z(c.x)
        for v in p.vertices: all_n[v] += 1; lo_n[v] += low
    s = []
    for i, p in enumerate(Wo):
        ax = abs(p.x - cx0)
        sharp = (lo_n[i] / all_n[i] if all_n[i] else 0.0) if front(p) else smooth(Lz + 0.004, Lz - 0.004, p.z)
        # 嘴缝两侧从中间就开始慢慢合拢（原来到 55% 嘴宽才开始，网格稀，张开是个梯形、像六边形的洞）：张开的形状是两头尖的椭圆
        bw = min(0.02, 0.0012 + max(0.0, ax - half * 0.15) * 0.5)
        b = smooth(half * 0.15, half * 1.02, ax)
        s.append(sharp * (1 - b) + smooth(Lz + bw, Lz - bw, p.z) * b)
    return Wo, s
def jaw_w(p, s):
    ax = abs(p.x - cx0)
    lat = 1.0 - smooth(half + 0.004, half + 0.035, ax)             # 只有下巴一带，两边的头发、耳朵不动
    depth = smooth(piv.y + 0.012, piv.y - 0.03, p.y)                 # 关节前面的
    neck = smooth(chinZ - 0.035, chinZ + 0.004, p.z)                 # 下巴底下往喉咙慢慢不动（领子不动）
    return s * lat * depth * neck
def keys_main(o):
    o.shape_key_add(name='Basis', from_mix=False)
    inv = o.matrix_world.inverted().to_3x3()
    Wo, s = lower_mask(o)
    kj = o.shape_key_add(name='jawOpen', from_mix=False); kw = o.shape_key_add(name='mouthWide', from_mix=False); kr = o.shape_key_add(name='mouthRound', from_mix=False)
    n = 0
    for i, p in enumerate(Wo):
        co = o.data.vertices[i].co
        wj = jaw_w(p, s[i]); lift = 0.0; drop = 0.0
        if s[i] < 0.5 and p.y < inY - 0.004:
            # 上唇整片往上抬（12 mm 里慢慢变小），原来只抬嘴缝上 8 mm 那一圈，网格稀（4 mm 一个点），抬出来一高一低像锯齿
            #   原来抬 2.2 mm、下巴转 14°，游戏里张嘴只看见一条细白线
            lift = LIFT * smooth(Lz + 0.013, Lz - 0.0002, p.z) * (1 - smooth(half * 0.1, half * 1.02, abs(p.x - cx0)))
        if s[i] > 0.5 and front(p):
            # 下唇比下巴多往下翻一点，露出下排牙的上沿
            drop = LL_DROP * s[i] * smooth(Lz - 0.013, Lz - 0.0006, p.z) * (1 - smooth(half * 0.15, half * 1.02, abs(p.x - cx0)))
        if wj > 1e-4 or lift > 1e-5 or drop > 1e-5:
            d = (Rj @ (p - piv) + piv) - p
            kj.data[i].co = co + inv @ (d * wj + Vector((0, 0, lift - drop))); n += 1
        dx, dz = p.x - cx0, p.z - Lz
        lips = smooth(half * 2.1, half * 0.9, math.hypot(dx, dz * 1.6)) * smooth(inY - 0.004, lipFront + 0.006, p.y)
        if lips > 1e-4:
            sg = 1 if dx >= 0 else -1
            corner = smooth(half * 1.6, half * 0.2, math.hypot(abs(dx) - half * 0.92, dz * 1.4))
            kw.data[i].co = co + inv @ (Vector((sg * 0.005 * corner, 0.002 * corner, 0.0005 * corner)) * lips)
            kr.data[i].co = co + inv @ (Vector((-dx * 0.26, -0.0038, -dz * 0.12)) * lips)
    return n
def keys_inner(o, wfn, up_drop=None):
    o.shape_key_add(name='Basis', from_mix=False)
    kj = o.shape_key_add(name='jawOpen', from_mix=False); inv = o.matrix_world.inverted().to_3x3()
    for i, v in enumerate(o.data.vertices):
        p = o.matrix_world @ v.co; w = wfn(i, p)
        if w > 1e-4: kj.data[i].co = v.co + inv @ (((Rj @ (p - piv) + piv) - p) * w)
        elif up_drop: kj.data[i].co = v.co + inv @ Vector((0, 0, -up_drop))   # 上排牙张嘴时往下垂一点
n = keys_main(mo)
# 下排牙 = 第二条弧（两条弧顶点数一样，编号在上排后面）。原来按高度分，上排牙的下沿（嘴缝下 0.6 mm）也被当成下排、
#   跟着下巴走，上排牙被拉成一整块白板挡住整个嘴
NUP = len(teeth.data.vertices) // 2
keys_inner(teeth, lambda i, p: 1.0 if i >= NUP else 0.0, UT_DROP)
keys_inner(mouth, lambda i, p: smooth(Lz + 0.003, Lz - 0.006, p.z))
log('MOUTH keys: face %d verts move' % n)

# ---------------------------------------------------------------- 导出（和 build_mike.py 同样的设置，打开形态键）
for o in sc.objects: o.select_set(o.type in ('MESH', 'ARMATURE'))
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_skins=True, export_animations=False,
    export_morph=True, export_morph_normal=True, export_image_format='JPEG', export_jpeg_quality=90, export_yup=True, export_apply=False,
    export_vertex_color='ACTIVE', export_active_vertex_color_when_no_material=True)
log('exported', OUT, round(os.path.getsize(OUT) / 1048576, 2), 'MB')
