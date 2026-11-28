# tools/blender/cut_mouth.py — 给没有嘴的模型补上嘴（mike_mouth.py 的通用版，按角色名查下面的 CFG）：
#   1 沿嘴缝把脸剪开（顺着现有的网格边找一条贴着嘴缝的路径，split，两个嘴角不剪 —— 不加新面，原来的法线逐角保留）
#   2 嘴里加上下两排牙（<名>_Teeth）和口腔（<名>_Mouth），全部绑在头骨上，权重 1
#   3 形态键 jawOpen / mouthWide / mouthRound（和 rpm_mouth.py / mike_mouth.py 同一套名字，web/lipsync.js 直接用）
#   骨骼、原有顶点的蒙皮权重都不动（剪开时新分出来的顶点照抄原来那个顶点的权重）
#   blender -b --factory-startup --python tools/blender/cut_mouth.py -- <in.glb> <out.glb> <角色名>
#   PROBE=<out.png>：不剪，按“标准朝向”（脸朝 −y、z 向上、按身高缩放到米）正交拍脸 + 网格线，用来量 CFG 里的嘴缝高度
#
#   模型各自的朝向和尺寸不一样（Uthana 绑的南希脸朝 +x、整个人只有 0.94 m），全部先临时挂到一个空物体下面
#   转到标准朝向（下面所有毫米数都按这个量），做完再摘下来，导出的坐标和原来一样
import bpy, bmesh, sys, os, math, heapq
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
a = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT, NAME = os.path.abspath(a[0]), os.path.abspath(a[1]), a[2]
log = lambda *x: print('CM', *x, flush=True)

# mat：脸所在的材质（None = 整个网格）；mesh：多个网格时脸在哪个（None = 顶点最多的）；bone：牙和口腔绑的骨头
# fwd：导入后脸朝哪边；height：标准朝向下按这个身高缩放（None = 不缩放）
# band：嘴缝附近找嘴唇前表面的高度范围（标准朝向，米）；cand：在这个范围里按贴图找嘴缝（最暗的一条线）
# half / cx：嘴宽的一半、嘴的中线（贴图上量不出来时用）；neck：这个高度以下不算头
# rgb：牙齿颜色；img：导出贴图格式
CFG = {
    'eleven':  dict(mat='eleven_head', mesh=None, bone='mixamorig:Head', fwd='-y', height=None, open=False, band=(1.215, 1.245), cand=(1.226, 1.240), half=0.020, cx=0.0, neck=1.17, img='JPEG'),
    'claudia': dict(mat=None, mesh=None, bone='head', fwd='-y', height=None, band=(1.63, 1.664), cand=(1.642, 1.662), half=0.022, cx=0.0, neck=1.58, img='AUTO', lift=0.0055, lldrop=0.0045, utdrop=0.0028, jaw=19),
    'eric':    dict(mat=None, mesh=None, bone='head', fwd='-y', height=None, band=(1.635, 1.680), cand=(1.650, 1.675), half=0.026, cx=-0.0145, lipwin=0.018, slit=0.0065, flood_x=0.7, flood_z=0.008, neck=1.57, img='AUTO', lift=0.006, lldrop=0.0045, utdrop=0.003, jaw=19),
    'carla':   dict(mat=None, mesh=None, bone='head', fwd='-y', height=None, band=(1.52, 1.575), cand=(1.537, 1.558), half=0.022, cx=0.0, neck=1.45, img='AUTO', lift=0.0095, lldrop=0.0045, utdrop=0.0058, jaw=21),
    'brenner': dict(mat=None, mesh=None, bone='mixamorig:Head', fwd='-y', height=1.85, open=False, groove=0.012, band=(1.598, 1.634), cand=(1.612, 1.632), half=0.025, cx=0.0, neck=1.5, img='AUTO'),
    'nancy':   dict(mat=None, mesh='Mesh_4_22', bone='mixamorig:Head', fwd='+x', height=1.68, open=False, groove=0.012, band=(1.49, 1.52), cand=(1.500, 1.512), half=0.0235, cx=-0.007, lipwin=0.02, neck=1.4, img='AUTO'),
    'mike_real': dict(mat=None, mesh=None, bone='head', fwd='-y', height=None, open=False, groove=0.012, band=(1.245, 1.271), cand=(1.255, 1.267), half=0.018, cx=-0.042, lipwin=0.02, neck=1.2, img='AUTO'),
    'hopper_s1': dict(mat=None, mesh=None, bone='mixamorig:Head', fwd='-y', height=1.88, open=False, groove=0.012, band=(1.60, 1.655), cand=(1.615, 1.648), half=0.028, cx=0.01, neck=1.45, img='AUTO'),
}
C = dict(CFG[NAME])
for k in ('band', 'cand'):
    if os.environ.get(k.upper()): C[k] = tuple(float(x) for x in os.environ[k.upper()].split(','))
JAW_DEG = float(os.environ.get('JAW_DEG', C.get('jaw', 17)))
LIFT = float(os.environ.get('LIFT', C.get('lift', 0.0042)))
LL_DROP = float(os.environ.get('LL_DROP', C.get('lldrop', 0.0035)))
UT_DROP = float(os.environ.get('UT_DROP', C.get('utdrop', 0.002)))

def smooth(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a))) if b != a else (1.0 if x >= b else 0.0)
    return t * t * (3 - 2 * t)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
sc = bpy.context.scene
for o in list(sc.objects):
    if o.type == 'MESH' and o.name.startswith('Icosphere'): bpy.data.objects.remove(o)
arm = next(o for o in sc.objects if o.type == 'ARMATURE')
for o in sc.objects:
    if o.type == 'MESH' and o.data.shape_keys and 'jawOpen' in o.data.shape_keys.key_blocks:
        raise SystemExit('CM this model already has a mouth (jawOpen) — run on the original glb (git show <commit>:web/assets/models/people/<name>.glb)')

# ---------------------------------------------------------------- 0) 转到标准朝向
tops = [o for o in sc.objects if o.parent is None]
ROT = {'-y': Matrix.Identity(4), '+x': Matrix.Rotation(math.radians(-90), 4, 'Z'), '-x': Matrix.Rotation(math.radians(90), 4, 'Z'), '+y': Matrix.Rotation(math.radians(180), 4, 'Z')}[C['fwd']]
bpy.context.view_layer.update()
def all_world_pts():
    P = []
    dg = bpy.context.evaluated_depsgraph_get()
    for o in sc.objects:
        if o.type == 'MESH' and len(o.data.vertices) > 200:
            e = o.evaluated_get(dg); m = e.to_mesh(); P += [o.matrix_world @ v.co for v in m.vertices]; e.to_mesh_clear()
    return P
S = 1.0
if C['height']:
    P = all_world_pts(); S = C['height'] / (max(p.z for p in P) - min(p.z for p in P))
    zmin = min(p.z for p in P)
M = Matrix.Scale(S, 4) @ ROT
if C['height']: M = Matrix.Translation((0, 0, -zmin * S)) @ M
E = bpy.data.objects.new('canon', None); sc.collection.objects.link(E); E.matrix_world = M
for o in tops: o.parent = E; o.matrix_parent_inverse = Matrix.Identity(4)
bpy.context.view_layer.update()
log('canonical frame: fwd %s scale %.4f' % (C['fwd'], S))

meshes = [o for o in sc.objects if o.type == 'MESH' and len(o.data.vertices) > 200]
if C['mat']: mo = next(o for o in meshes if any(m and m.name == C['mat'] for m in o.data.materials))
elif C['mesh']: mo = next(o for o in meshes if o.name == C['mesh'])
else:
    # 脸在哪个网格：头骨附近顶点最多的那个
    hb_ = arm.pose.bones[C['bone']]; HP = arm.matrix_world @ hb_.head
    mo = max(meshes, key=lambda o: sum(1 for v in o.data.vertices if ((o.matrix_world @ v.co) - HP).length < 0.15))
me = mo.data; MW = mo.matrix_world; N3 = MW.to_3x3()
W = [MW @ v.co for v in me.vertices]
VN = [(N3 @ v.normal).normalized() for v in me.vertices]
HI = [i for i, m in enumerate(me.materials) if m and m.name == C['mat']][0] if C['mat'] else None
head_v = set()
for p in me.polygons:
    if HI is None or p.material_index == HI: head_v.update(p.vertices)
if C['neck'] is not None: head_v = set(i for i in head_v if W[i].z > C['neck'])
HP = arm.matrix_world @ arm.pose.bones[C['bone']].head
log('mesh', mo.name, 'verts', len(W), 'head verts', len(head_v), 'head bone at', [round(c, 4) for c in HP])

if os.environ.get('PROBE'):
    # 正交正面 + 网格线（绿），中心在头骨上面 2 cm、前面；打印像素和高度的换算
    H = [W[i] for i in head_v if (W[i] - HP).length < 0.2]
    cz = float(os.environ.get('PCZ', HP.z)); cx = float(os.environ.get('PCX', sum(p.x for p in H) / len(H)))
    blk = bpy.data.materials.new('wire'); blk.diffuse_color = (0, 1, 0, 1)
    d = mo.copy(); d.data = mo.data.copy(); sc.collection.objects.link(d); d.data.materials.clear(); d.data.materials.append(blk)
    w = d.modifiers.new('w', 'WIREFRAME'); w.thickness = 0.00025 / S; w.use_relative_offset = False
    sc.render.engine = 'BLENDER_WORKBENCH'; sc.display.shading.light = 'FLAT'; sc.display.shading.color_type = 'TEXTURE'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    SC = float(os.environ.get('PSCALE', 0.12)); PX = 500
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = SC; cam.data.clip_end = 20
    sc.render.resolution_x = sc.render.resolution_y = PX
    cam.location = (cx, -3.0, cz); cam.rotation_euler = (math.pi / 2, 0, 0)
    sc.render.filepath = os.environ['PROBE']; bpy.ops.render.render(write_still=True)
    ymin = min(p.y for p in H)
    prof = sorted(set((round(W[i].z, 3), round(W[i].y, 4)) for i in head_v if abs(W[i].x - cx) < 0.003 and W[i].y < ymin + 0.03 and VN[i].y < -0.3), reverse=True)
    log('PROBE centre x %.4f z %.4f  %.3f mm/px  row r -> z = %.4f - (r - %d) * %.6f' % (cx, cz, SC / PX * 1000, cz, PX // 2, SC / PX))
    log('PROBE midline front profile (z, y):', prof)
    raise SystemExit(0)

# ---------------------------------------------------------------- 1) 嘴的位置：中线 x、嘴唇最前面 y、嘴缝 z（贴图上嘴唇之间最暗的那条线）、嘴宽（嘴唇红色的范围）
img = None
mat0 = me.materials[HI] if HI is not None else me.materials[0]
for n in mat0.node_tree.nodes:
    if n.type == 'TEX_IMAGE' and n.image: img = n.image; break
PX_ = list(img.pixels); IW, IH = img.size
uvl = me.uv_layers.active.data
vuv = {}
for p in me.polygons:
    if HI is not None and p.material_index != HI: continue
    for li, vi in zip(p.loop_indices, p.vertices): vuv[vi] = uvl[li].uv
def col(vi):
    u, v = vuv[vi]; x = int((u % 1) * IW) % IW; y = int((v % 1) * IH) % IH; o4 = (y * IW + x) * 4
    return PX_[o4:o4 + 3]
b0, b1 = C['band']
band = [i for i in head_v if b0 < W[i].z < b1 and VN[i].y < -0.5]
cxg = C['cx']
ymin = min(W[i].y for i in band if abs(W[i].x - cxg) < C.get('lipwin', 0.03))
fr = [i for i in band if W[i].y < ymin + 0.0015]
cx0 = sum(W[i].x for i in fr) / len(fr)
lipFront = ymin
rows = {}
for i in band:
    if abs(W[i].x - cx0) > 0.003 or i not in vuv: continue
    rows.setdefault(round(W[i].z / 0.001), []).append(i)
prof = []
for k in sorted(rows):
    ids = rows[k]; yf = min(W[i].y for i in ids); ids = [i for i in ids if W[i].y < yf + 0.004]
    cs = [col(i) for i in ids]; r = sum(c[0] for c in cs) / len(cs); g = sum(c[1] for c in cs) / len(cs); b = sum(c[2] for c in cs) / len(cs)
    prof.append((k * 0.001, yf, 0.3 * r + 0.59 * g + 0.11 * b, r - (g + b) / 2))
for z, yf, lum, red in prof: log('  prof z %.3f  front y %.4f  lum %.3f  red %.3f' % (z, yf, lum, red))
c0, c1 = C['cand']
cand = [p for p in prof if c0 < p[0] < c1]
Lz = min(cand, key=lambda p: p[2])[0] if cand else (c0 + c1) / 2
Lz = float(os.environ.get('LZ', Lz))
seam = [i for i in head_v if abs(W[i].z - Lz) < 0.0025 and VN[i].y < -0.2 and i in vuv]
skin_red = sorted(col(i)[0] - (col(i)[1] + col(i)[2]) / 2 for i in seam if abs(W[i].x - cx0) > 0.035)
base = skin_red[len(skin_red) // 2] if skin_red else 0.18
reds = [(W[i].x - cx0) for i in seam if col(i)[0] - (col(i)[1] + col(i)[2]) / 2 > base + 0.06 and abs(W[i].x - cx0) < 0.035]
m_half = (max(reds) - min(reds)) / 2 if len(reds) > 4 else 0
if 0.017 <= m_half <= 0.027: half = m_half; cx0 += (max(reds) + min(reds)) / 2
else: log('MOUTH red extent %.4f implausible -> using CFG half %.4f' % (m_half, C['half'])); half = C['half']
half = float(os.environ.get('HALF', half)); cx0 = float(os.environ.get('CX', cx0))
log('MOUTH centre x %.4f  lip front y %.4f  seam z %.4f  half width %.4f  (lip red samples %d, skin red %.3f)' % (cx0, lipFront, Lz, half, len(reds), base))
inY = lipFront + 0.028
piv = Vector((cx0, lipFront + 0.08, Lz + 0.025))
chinZ = min(W[i].z for i in head_v if abs(W[i].x - cx0) < 0.01 and W[i].y < lipFront + 0.03 and W[i].z > Lz - 0.09)
log('MOUTH pivot %s  chin z %.4f' % ([round(c, 4) for c in piv], chinZ))

# ---------------------------------------------------------------- 2) 沿嘴缝剪开
bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table(); bm.edges.ensure_lookup_table()
cn = [tuple(c.vector) for c in me.corner_normals]
weld = {}; cell = {}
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
    if not nodes: return None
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
r = None
# 嘴本来就是开的（RenderPeople 的绑骨扫描：上下唇在嘴缝处是两排重合、不相连的顶点，边是开口边）：不用剪，
#   嘴缝高度、嘴宽按那圈开口边量；上下唇按网格连通分（从下巴往上漫，漫不过嘴缝）
bm.edges.ensure_lookup_table()
open_e = [e for e in bm.edges if e.is_boundary and all(v.index in head_v and abs(W[v.index].x - cx0) < half + 0.006 and abs(W[v.index].z - Lz) < 0.012 and W[v.index].y < lipFront + 0.02 for v in e.verts)]
OPEN = len(open_e) >= 6 if C.get('open') is None else C['open']
if not OPEN:
    for bz, ny in ((0.007, -0.25), (0.01, 0.0), (0.014, 0.4)):
        r = find_path(bz, ny)
        if r: break
if not r and not OPEN: raise SystemExit('CM no seam path along existing edges — the mesh cannot be cut here')
if OPEN:
    ov = sorted({v.index for e in open_e for v in e.verts}, key=lambda i: W[i].x)
    fy = min(W[i].y for i in ov)
    outer = [i for i in ov if W[i].y < fy + 0.006]                     # 外面那圈（嘴唇外沿），里面那圈是嘴唇内侧的边
    zs_ = sorted(W[i].z for i in outer)
    Lz = zs_[len(zs_) // 2]
    xs_ = [W[i].x for i in ov]
    half = max(half, (max(xs_) - min(xs_)) / 2 + 0.001); cx0 = (max(xs_) + min(xs_)) / 2
    inner_y = max(W[i].y for i in ov if abs(W[i].x - cx0) < half * 0.4)
    log('MOUTH open-edge verts y:', sorted(round(W[i].y, 4) for i in ov))
    pts = sorted({(round(W[i].x, 6), W[i].z) for i in outer})
    inY = lipFront + 0.028
    piv = Vector((cx0, lipFront + 0.08, Lz + 0.025))
    log('MOUTH already open: %d open edges, seam z %.4f, x %.4f..%.4f -> centre %.4f half %.4f, lip inner edge y %.4f' % (len(open_e), Lz, min(xs_), max(xs_), cx0, half, inner_y))
    # RenderPeople 的嘴唇往里卷了 15–20 mm 才到开口（一个窄口袋），牙只能放在口袋后面，张嘴时几乎看不见。
    #   把口袋里比嘴唇前沿深 POCKET mm 的面删掉（只删面，顶点、权重不动），牙放到正常位置（嘴唇后面 5–6 mm）
    POCKET = float(os.environ.get('POCKET', 0.0055))
    bm.faces.ensure_lookup_table()
    _hb = bm.copy(); _hb.transform(MW); bvh0 = BVHTree.FromBMesh(_hb); _hb.free()
    def pocket_ok(f):
        c = sum((W[v.index] for v in f.verts), Vector()) / len(f.verts)
        if not (all(v.index in head_v for v in f.verts) and c.y > lipFront + POCKET and abs(c.x - cx0) < half + 0.006 and abs(c.z - Lz) < 0.018): return False
        # 只删嘴里面的面（从它往前看会被嘴唇挡住）；脸颊外皮前面什么都没有
        h = bvh0.ray_cast(c + Vector((0, -0.0004, 0)), Vector((0, -1, 0)), 0.05)
        return h[0] is not None
    seed = [f for e in open_e for f in e.link_faces if pocket_ok(f)]
    kill = set(seed); todo = list(seed)
    while todo:
        f = todo.pop()
        for e in f.edges:
            for g in e.link_faces:
                if g not in kill and pocket_ok(g): kill.add(g); todo.append(g)
    if kill and not os.environ.get('KEEP_POCKET'):
        keep_cn = [cn[li] for p in me.polygons if bm.faces[p.index] not in kill for li in p.loop_indices]
        bmesh.ops.delete(bm, geom=list(kill), context='FACES_ONLY')
        bm.to_mesh(me); me.update()
        if len(keep_cn) == len(me.loops): me.normals_split_custom_set(keep_cn)
        else: log('WARN pocket corner count', len(keep_cn), len(me.loops))
        inner_y = lipFront + POCKET
        log('MOUTH pocket: removed %d faces deeper than %.1f mm behind the lip front' % (len(kill), POCKET * 1000))
    bm.free()
else:
    s0, s1, prev = r
    path = [s1]
    while path[-1] != s0: path.append(prev[path[-1]])
    path.reverse()
    pe = [e for e in (bm.edges.get((bm.verts[path[k]], bm.verts[path[k + 1]])) for k in range(len(path) - 1)) if e]
    zs = [W[i].z for i in path]; PXs = [W[i].x for i in path]
    mono = all(PXs[k + 1] >= PXs[k] - 1e-6 for k in range(len(PXs) - 1))
    log('MOUTH seam path: %d edges (%d verts incl. uv-seam pairs), z %.4f..%.4f (%.1f mm), x %.4f..%.4f, monotonic in x: %s' % (len(pe), len(path), min(zs), max(zs), (max(zs) - min(zs)) * 1000, PXs[0], PXs[-1], mono))
    pts = sorted({(round(W[i].x, 6), W[i].z) for i in path})
def path_z(x):
    if x <= pts[0][0]: return pts[0][1]
    for (x0, z0), (x1, z1) in zip(pts, pts[1:]):
        if x <= x1: return z0 + (z1 - z0) * ((x - x0) / (x1 - x0) if x1 > x0 else 0)
    return pts[-1][1]
if not OPEN:
    nv0 = len(bm.verts)
    sv = [bm.verts[i] for i in path if i not in (s0, s1)]
    bmesh.ops.split_edges(bm, edges=pe, verts=sv, use_verts=True)
    bm.to_mesh(me); bm.free(); me.update()
    if len(cn) == len(me.loops): me.normals_split_custom_set(cn)
    else: log('WARN corner count changed', len(cn), len(me.loops))
    log('MOUTH split: %d new verts (seam kept closed at both corners)' % (len(me.vertices) - nv0))

# ---------------------------------------------------------------- 3) 牙齿和口腔
PRE = NAME
def matl(name, rgb, rough):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = rough; m.diffuse_color = (*rgb, 1)
    return m
def skin_to_head(o):
    o.parent = arm; o.matrix_parent_inverse = arm.matrix_world.inverted()
    g = o.vertex_groups.new(name=C['bone']); g.add(list(range(len(o.data.vertices))), 1.0, 'REPLACE')
    md = o.modifiers.new('Armature', 'ARMATURE'); md.object = arm
TILT = float(os.environ.get('TILT', C.get('tilt', 0.35)))   # 上门牙往后斜（每往上 1 mm 往后 TILT mm）：嘴唇上面的皮往里收，竖直的牙顶会戳出去
def arc_band(bm, R, cy, z0, z1, th, a0=-1.15, a1=1.15, seg=28):
    rings = []
    for k in range(seg + 1):
        t = a0 + (a1 - a0) * k / seg
        ring = []
        for r_, z in ((R, z0), (R, z1), (R - th, z1), (R - th, z0)):
            ring.append(bm.verts.new((cx0 + math.sin(t) * r_, cy - math.cos(t) * r_ + TILT * max(0.0, z - Lz), z)))
        rings.append(ring)
    for k in range(seg):
        A, B = rings[k], rings[k + 1]
        for q in range(4): bm.faces.new((A[q], B[q], B[(q + 1) % 4], A[(q + 1) % 4]))
    bm.faces.new(tuple(reversed(rings[0]))); bm.faces.new(tuple(rings[-1]))
hb = bmesh.new(); hb.from_mesh(me); hb.transform(MW); bvh = BVHTree.FromBMesh(hb)
fwd = Vector((0, -1, 0))
def inside(p, gap=0.0015):
    hit = bvh.ray_cast(p, fwd)
    if OPEN:
        # 嘴开着：往前打射线碰到嘴唇（外皮背面或者嘴唇内侧都算）就是在嘴里；正好从嘴缝穿出去的也算
        if hit[0] is None: return abs(p.z - Lz) < C.get('slit', 0.003) and abs(p.x - cx0) < half
        if abs(hit[1].y) < 0.5: return True   # 擦到嘴里两侧的口腔壁（RenderPeople 嘴里有一个窄的口袋），从外面看不见
        return hit[3] >= gap
    # 嘴缝是一道沟（扫描模型：嘴唇在嘴缝处往里折）：射线打到沟壁（法线朝后）也算在嘴里
    if hit[0] is None: return False
    if abs(hit[0].z - Lz) < C.get('groove', 0.006) and abs(hit[1].z) > 0.6: return True   # 沟壁（朝上 / 朝下）：嘴唇内侧，贴着也没关系
    return hit[3] >= gap and (hit[1].dot(fwd) > 0 or abs(hit[0].z - Lz) < C.get('groove', 0.006))
R = half * 0.86
def build_teeth(ty, a1, top=0.008):
    tb = bmesh.new()
    arc_band(tb, R, ty, Lz - 0.0010, Lz + top, 0.0026, -a1, a1)
    arc_band(tb, R - 0.0012, ty, Lz - 0.0068, Lz - 0.0002, 0.0024, -a1 + 0.08, a1 - 0.08)
    bmesh.ops.recalc_face_normals(tb, faces=tb.faces)
    return tb
ty = (inner_y + 0.0015 + R) if OPEN else (lipFront + 0.0045 + R); a1 = 1.15; top = 0.008
for it in range(60):
    tb = build_teeth(ty, a1, top)
    bad = [v.co for v in tb.verts if not inside(v.co)]
    if it == 0 and bad:
        log('MOUTH teeth first try: %d verts outside, e.g.' % len(bad), [(round(p.x - cx0, 4), round(p.y, 4), round(p.z - Lz, 4)) for p in bad[:4]])
        for p in bad[:3]:
            h = bvh.ray_cast(p, fwd); log('MOUTH   ray', None if h[0] is None else (round(h[3], 4), [round(c, 2) for c in h[1]]))
    if not bad or it == 59:
        if bad and os.environ.get('TDEBUG'):
            for p in bad[:12]:
                h = bvh.ray_cast(p, fwd); log('MOUTH   bad rel (%.4f %.4f %.4f)' % (p.x - cx0, p.y - lipFront, p.z - Lz), None if h[0] is None else ('dist %.4f n %s hitz %.4f' % (h[3], [round(c, 2) for c in h[1]], h[0].z - Lz)))
        break
    cen = [p for p in bad if abs(p.x - cx0) < R * 0.6]
    # 中间戳出去：先把上排牙变矮（最矮 5 mm），还不行再往后挪
    if cen and top > 0.0052 and any(p.z > Lz + 0.004 for p in cen): top -= 0.0005
    elif cen: ty += 0.0005
    else: a1 -= 0.04
    tb.free()
log('MOUTH teeth: arc front %.1f mm behind lip front, half-angle %.2f rad, upper row %.1f mm tall above seam, %d tries, %d verts still outside' % ((ty - R - lipFront) * 1000, a1, top * 1000, it + 1, len(bad)))
tm = bpy.data.meshes.new(PRE + '_teeth'); tb.to_mesh(tm); tb.free()
teeth = bpy.data.objects.new(PRE + '_teeth', tm); sc.collection.objects.link(teeth); tm.materials.append(matl(PRE + '_Teeth', (0.62, 0.58, 0.5), 0.55))
bm_ = bmesh.new(); bmesh.ops.create_uvsphere(bm_, u_segments=24, v_segments=14, radius=1.0)
cav = Vector((cx0, ty - R + 0.019, Lz - 0.002)); rad = Vector((half * 1.05, 0.024, 0.017))
for v in bm_.verts: v.co = Vector((cav.x + v.co.x * rad.x, cav.y + v.co.y * rad.y, cav.z + v.co.z * rad.z))
bmesh.ops.reverse_faces(bm_, faces=bm_.faces)
mm_ = bpy.data.meshes.new(PRE + '_mouth'); bm_.to_mesh(mm_); bm_.free()
mouth = bpy.data.objects.new(PRE + '_mouth', mm_); sc.collection.objects.link(mouth)
mmat = matl(PRE + '_Mouth', (0.32, 0.085, 0.08), 0.6); mmat.use_backface_culling = True; mm_.materials.append(mmat)
hb.free()
for o in (teeth, mouth):
    for p in o.data.polygons: p.use_smooth = True
    skin_to_head(o)

# ---------------------------------------------------------------- 4) 形态键
Rj = Matrix.Rotation(math.radians(JAW_DEG), 3, 'X')
def front(p): return p.y < inY - 0.002 and abs(p.x - cx0) < half * 0.9 and Lz - 0.03 < p.z < Lz + 0.014
def lower_mask(o):
    m_ = o.data; Wo = [o.matrix_world @ v.co for v in m_.vertices]
    lo_n = [0] * len(Wo); all_n = [0] * len(Wo)
    if OPEN:
        # 嘴本来开着：从下巴往上沿网格漫，漫不过嘴缝（上下唇不相连），漫到的 = 下唇
        nb = [[] for _ in Wo]
        for e in m_.edges: x_, y_ = e.vertices; nb[x_].append(y_); nb[y_].append(x_)
        # 贴图接缝（glTF 导入时按 UV 拆开的重合顶点）也算连着：不然漫到一边、另一边不动，张嘴时裂一条缝
        #   嘴缝那一排（上下唇重合的点）不连
        cellw = {}
        for i, p in enumerate(Wo):
            if (p - HP).length < 0.25: cellw.setdefault((round(p.x / 5e-5), round(p.y / 5e-5), round(p.z / 5e-5)), []).append(i)
        nw = 0
        for ids in cellw.values():
            if len(ids) < 2: continue
            p = Wo[ids[0]]
            if abs(p.z - Lz) < C.get('lipline', 0.003) and abs(p.x - cx0) < half * 1.05 and p.y < lipFront + 0.014: continue
            for i in ids:
                for j in ids:
                    if i != j: nb[i].append(j); nw += 1
        log('MOUTH uv-seam links for the lower-lip flood: %d' % nw)
        # 开口边上的点（上下唇各一排、两两重合）可以比嘴缝高一点（埃里克的嘴缝高低起伏 6 mm）：只在离嘴角远的地方放宽，
        #   嘴角那里上下唇是连着的，放宽了会漫进上唇
        ecount = {}
        for p_ in m_.polygons:
            for ek in p_.edge_keys: ecount[ek] = ecount.get(ek, 0) + 1
        bnd = set(v for ek, c in ecount.items() if c == 1 for v in ek)
        def ok(i):
            p = Wo[i]
            if not (front(p) and abs(p.x - cx0) < half * 0.9): return False
            return p.z < Lz + 0.001 or (abs(p.x - cx0) < half * C.get('flood_x', 0.0) and p.z < Lz + C.get('flood_z', 0.0)) or (i in bnd and abs(p.x - cx0) < half * 0.7 and p.z < Lz + 0.0045)
        reached = set(i for i, p in enumerate(Wo) if ok(i) and p.z < Lz - 0.004 and abs(p.x - cx0) < half * 0.8)
        todo = list(reached)
        while todo:
            i = todo.pop()
            for j in nb[i]:
                if j not in reached and ok(j): reached.add(j); todo.append(j)
        log('MOUTH lower-lip flood: %d verts, %d above seam+2mm (should be 0)' % (len(reached), sum(1 for i in reached if Wo[i].z > Lz + 0.002)))
        for i in reached: lo_n[i] = all_n[i] = 1
        for i in range(len(Wo)):
            if i not in reached: all_n[i] = 1
    else:
        for p in m_.polygons:
            c = sum((Wo[v] for v in p.vertices), Vector()) / len(p.vertices)
            low = c.z < path_z(c.x)
            for v in p.vertices: all_n[v] += 1; lo_n[v] += low
    s = []
    for i, p in enumerate(Wo):
        ax = abs(p.x - cx0)
        sharp = (lo_n[i] / all_n[i] if all_n[i] else 0.0) if front(p) else smooth(Lz + 0.004, Lz - 0.004, p.z)
        bw = min(0.02, 0.0012 + max(0.0, ax - half * 0.15) * 0.5)
        b = smooth(half * 0.15, half * 1.02, ax)
        s.append(sharp * (1 - b) + smooth(Lz + bw, Lz - bw, p.z) * b)
    return Wo, s
def jaw_w(p, s):
    ax = abs(p.x - cx0)
    lat = 1.0 - smooth(half + 0.004, half + 0.035, ax)
    depth = smooth(piv.y + 0.012, piv.y - 0.03, p.y)
    neck = smooth(chinZ - 0.035, chinZ + 0.004, p.z)
    return s * lat * depth * neck
def keys_main(o):
    o.shape_key_add(name='Basis', from_mix=False)
    inv = o.matrix_world.inverted().to_3x3()
    Wo, s = lower_mask(o)
    kj = o.shape_key_add(name='jawOpen', from_mix=False); kw = o.shape_key_add(name='mouthWide', from_mix=False); kr = o.shape_key_add(name='mouthRound', from_mix=False)
    n = 0
    for i, p in enumerate(Wo):
        if (p - HP).length > 0.25: continue   # 头以外（身子、手）不动
        co = o.data.vertices[i].co
        wj = jaw_w(p, s[i]); lift = 0.0; drop = 0.0
        if s[i] < 0.5 and p.y < inY - 0.004:
            lift = LIFT * smooth(Lz + 0.013, Lz - 0.0002, p.z) * (1 - smooth(half * 0.1, half * 1.02, abs(p.x - cx0)))
        if s[i] > 0.5 and front(p):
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
        elif up_drop: kj.data[i].co = v.co + inv @ Vector((0, 0, -up_drop))
bpy.context.view_layer.update()
n = keys_main(mo)
NUP = len(teeth.data.vertices) // 2
keys_inner(teeth, lambda i, p: 1.0 if i >= NUP else 0.0, UT_DROP)
keys_inner(mouth, lambda i, p: smooth(Lz + 0.003, Lz - 0.006, p.z))
log('MOUTH keys: face %d verts move' % n)

# ---------------------------------------------------------------- 5) 摘掉临时的空物体（回到原来的坐标），导出
for o in tops: o.parent = None
bpy.data.objects.remove(E)
bpy.context.view_layer.update()
for o in sc.objects: o.select_set(o.type in ('MESH', 'ARMATURE', 'EMPTY'))
kw = dict(export_image_format=C['img'])
if C['img'] == 'JPEG': kw['export_jpeg_quality'] = 90
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_skins=True, export_animations=False,
    export_morph=True, export_morph_normal=True, export_yup=True, export_apply=False, **kw)
log('exported', OUT, round(os.path.getsize(OUT) / 1048576, 2), 'MB')
