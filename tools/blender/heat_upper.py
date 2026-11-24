# heat_upper.py — 只重算上半身权重（骨骼热度），不改网格：fix_character.py 的第 4、5 步。手 / 头 / 腰以下保留原权重
#   blender -b --factory-startup --python tools/blender/heat_upper.py -- <in.glb> <out.glb>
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
bpy.ops.import_scene.gltf(filepath=IN, merge_vertices=False)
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
SC = float(os.environ.get("SC", "40"))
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
log('done', json.dumps(dict(verts=len(body.data.vertices), heatEmpty=empty, noWeight=noW, out=OUT)))
