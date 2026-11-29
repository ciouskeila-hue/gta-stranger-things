# tools/blender/hopper_open_eyes.py
# 霍普头网格 Hawkins_Police_Officer_Convert_Material #2_0.001 在眼球区域极稀疏：
# 覆盖左右眼球的皮肤面都是跨越 15-20mm 的大三角形（面中心离眼球中心最近也有 ~14.5mm，
# 1.8倍眼球半径），所以 face_eyes.py 里按“面中心落在眼睛椭圆内”判定的裁剪（cutW/cutH）
# 在这个网格上一个面都framed不中——不是容差设错，是网格本身没有小到能被单独删除的面。
#
# 做法：
#   1. 先找出覆盖/紧邻眼球的那几个大面（用“面上离眼球中心最近的点” <= 2.5倍眼球半径 筛选，
#      这个半径只是用来找「候选大面」，不是最终删除半径）。
#   2. 对这些候选面在 Basis 层做两次边细分（每次四分），新顶点坐标 = 原边两端点中点；
#      对 6 个形态键（Basis/jawOpen/mouthWide/mouthRound/blinkR/blinkL）都用同样的中点
#      插值写一份，新顶点在每个形态键里的坐标都正确，不会在切换表情时跳缝。
#      顶点组（骨骼权重）新顶点 = 两端点权重按同样的中点规则平均，保证蒙皮不断裂。
#      UV 新顶点 = 两端点 UV 中点。
#   3. 细分后重新按“面上最近点在 0.9~1.1 倍眼球半径之间”筛选，删除这批真正贴着眼球
#      正前方的小面（只删这一圈，不碰眼睑/眉毛区域的面）。
#   4. 已有的 hopper_s1_eyesocket_L/R 网格留在场景里给开口补暗色内腔，不用重新生成。
#   5. 导出。
#
# 用法： blender -b --factory-startup --python tools/blender/hopper_open_eyes.py -- <in.glb> <out.glb>
import bpy, bmesh, sys, os, math
from mathutils import Vector
from mathutils.bvhtree import BVHTree

a = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = os.path.abspath(a[0]), os.path.abspath(a[1])
log = lambda *x: print('HOE', *x, flush=True)

CAND_MULT = float(os.environ.get('CAND_MULT', 2.6))   # 找候选大面的半径倍数
CUT_LO = float(os.environ.get('CUT_LO', 0.90))          # 最终删除窗口下界（倍眼球半径）
CUT_HI = float(os.environ.get('CUT_HI', 1.10))          # 最终删除窗口上界
SUBDIV_ROUNDS = int(os.environ.get('SUBDIV_ROUNDS', 2))

EYE_R = 0.0079
EYEBALLS = {
    'L': Vector((0.032, -0.106, 1.702)),
    'R': Vector((-0.014, -0.111, 1.702)),
}

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
sc = bpy.context.scene
for o in list(sc.objects):
    if o.type == 'MESH' and o.name.startswith('Icosphere'):
        bpy.data.objects.remove(o)

arm = next(o for o in sc.objects if o.type == 'ARMATURE')
eye_bones = [b.name for b in arm.data.bones if 'eye' in b.name.lower() and b.name != 'mixamorig:Head']
if not eye_bones:
    raise SystemExit('HOE no eye bones found — run add_eyes_hopper.py first')
log('found eye bones', eye_bones)

meshes = [o for o in sc.objects if o.type == 'MESH']
mo = max((o for o in meshes if o.data.shape_keys and 'jawOpen' in o.data.shape_keys.key_blocks),
          key=lambda o: len(o.data.vertices))
me = mo.data
MW = mo.matrix_world.copy()
log('head mesh', mo.name, 'verts', len(me.vertices), 'faces', len(me.polygons))

sk = me.shape_keys
if sk is None:
    raise SystemExit('HOE head mesh has no shape keys')
KEY_NAMES = [kb.name for kb in sk.key_blocks]
log('shape keys', KEY_NAMES)
if set(KEY_NAMES) != {'Basis', 'jawOpen', 'mouthWide', 'mouthRound', 'blinkR', 'blinkL'}:
    raise SystemExit('HOE unexpected shape key set: %s' % KEY_NAMES)

balls = {o.name[-1]: o for o in meshes if o.name.lower().startswith('hopper_s1_eyeball_')}
sockets = {o.name[-1]: o for o in meshes if o.name.lower().startswith('hopper_s1_eyesocket_')}
log('eyeball meshes', {k: v.name for k, v in balls.items()}, 'socket meshes', {k: v.name for k, v in sockets.items()})
if set(balls) != {'L', 'R'}:
    raise SystemExit('HOE expected eyeball_L/R, got %s' % list(balls))

# ---------------------------------------------------------------- world-space vertex positions (Basis)
W = [MW @ v.co for v in me.vertices]

# ---------------------------------------------------------------- step 1: find candidate big faces per eye
def closest_point_on_face(c, verts):
    from mathutils.geometry import closest_point_on_tri as cpot
    mind = None
    for i in range(1, len(verts) - 1):
        cp = cpot(c, verts[0], verts[i], verts[i + 1])
        d = (cp - c).length
        if mind is None or d < mind:
            mind = d
    return mind

cand_faces = {}
for side, c in EYEBALLS.items():
    thresh = EYE_R * CAND_MULT
    hit = []
    for p in me.polygons:
        verts = [W[vi] for vi in p.vertices]
        d = closest_point_on_face(c, verts)
        if d <= thresh:
            hit.append(p.index)
    cand_faces[side] = set(hit)
    log('eye', side, 'candidate big faces (thresh %.1fmm):' % (thresh * 1000), sorted(hit))

all_cand = set().union(*cand_faces.values())
if not all_cand:
    raise SystemExit('HOE no candidate faces found near either eyeball — geometry assumptions stale')

# ---------------------------------------------------------------- step 2: subdivide candidate faces (bmesh, Basis layer)
# Build bmesh from Basis positions (local space, matches me.vertices currently since Basis == current eval basis)
bm = bmesh.new()
bm.from_mesh(me)
bm.verts.ensure_lookup_table()
bm.faces.ensure_lookup_table()
bm.edges.ensure_lookup_table()

# custom data layers to carry shape-key coords (local space) + vertex group weights through subdivide
# We will instead do our OWN subdivision bookkeeping in parallel python arrays, not rely on bmesh interpolation,
# so we keep full control over shape keys / weights / uv.

# Record per-vertex-group weights from the object (local, per-vertex) before subdivision
vgroups = mo.vertex_groups
nverts0 = len(me.vertices)
weights0 = [dict() for _ in range(nverts0)]
for vi in range(nverts0):
    for g in mo.data.vertices[vi].groups:
        weights0[vi][g.group] = g.weight

# Record shape key local-space coords per vertex (local space, consistent with bm.verts co before transform)
key_coords0 = {kn: [tuple(sk.key_blocks[kn].data[vi].co) for vi in range(nverts0)] for kn in KEY_NAMES}

uv_layer = bm.loops.layers.uv.get('UVMap')
if uv_layer is None:
    raise SystemExit('HOE no UVMap layer found')

target_faces = set()
for side in ('L', 'R'):
    target_faces |= cand_faces[side]
bm_target = [bm.faces[i] for i in sorted(target_faces)]
log('subdividing %d candidate faces, %d rounds' % (len(bm_target), SUBDIV_ROUNDS))

# custom int layer to tag original vertex index (or -1 for new), so we can rebuild shape key arrays afterwards
idx_layer = bm.verts.layers.int.new('orig_idx')
for v in bm.verts:
    v[idx_layer] = v.index

# custom float layers to carry local-space shape key coordinates per axis per key, so bmesh subdivide's
# built-in linear interpolation (for edge midpoints) keeps them consistent automatically.
key_layers = {}
for kn in KEY_NAMES:
    if kn == 'Basis':
        continue
    lx = bm.verts.layers.float.new('sk_%s_x' % kn)
    ly = bm.verts.layers.float.new('sk_%s_y' % kn)
    lz = bm.verts.layers.float.new('sk_%s_z' % kn)
    key_layers[kn] = (lx, ly, lz)
    for v in bm.verts:
        co = key_coords0[kn][v.index]
        v[lx], v[ly], v[lz] = co

# weight layers: one float layer per vertex group actually used near target faces (sparse elsewhere -> 0)
used_groups = sorted(set(g for vi in {vi for f in bm_target for v in f.verts for vi in [v.index]} for g in weights0[vi].keys()))
# simpler: just carry ALL groups that appear on any vertex of target faces or their neighbours
touched_verts = set()
for f in bm_target:
    for v in f.verts:
        touched_verts.add(v.index)
        for e in v.link_edges:
            touched_verts.add(e.other_vert(v).index)
used_groups = sorted(set(g for vi in touched_verts for g in weights0[vi].keys()))
log('vertex groups touched near candidate faces:', [vgroups[g].name for g in used_groups])
wlayers = {}
for g in used_groups:
    l = bm.verts.layers.float.new('vg_%d' % g)
    wlayers[g] = l
    for v in bm.verts:
        v[l] = weights0[v.index].get(g, 0.0) if v.index < nverts0 else 0.0

edges_to_sub = set()
for f in bm_target:
    for e in f.edges:
        edges_to_sub.add(e)

for rnd in range(SUBDIV_ROUNDS):
    bm.edges.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    # recompute which faces are still "in the target region" by orig_idx ancestry: use a tag layer on faces
    # simplest robust approach: re-select faces whose centroid proximity (local space, approx via idx) --
    # instead track by storing face reference set directly across the operator call using return data.
    ret = bmesh.ops.subdivide_edges(bm, edges=list(edges_to_sub), cuts=1, use_grid_fill=True)
    geom = ret['geom_inner'] + ret['geom']
    new_faces = [el for el in geom if isinstance(el, bmesh.types.BMFace)]
    new_edges = [el for el in geom if isinstance(el, bmesh.types.BMEdge)]
    bm.faces.ensure_lookup_table()
    bm.edges.ensure_lookup_table()
    edges_to_sub = set(new_edges) if new_edges else set(e for f in new_faces for e in f.edges)
    log('subdivide round', rnd + 1, '-> new faces', len(new_faces), 'new edges', len(new_edges))

bm.verts.ensure_lookup_table()
bm.faces.ensure_lookup_table()
log('after subdivision: verts', len(bm.verts), 'faces', len(bm.faces))

# ---------------------------------------------------------------- step 3: delete faces within final cut window
# 最终删除窗口：不用到眼球中心的 3D 欧氏距离（眼窝凹陷会让“最近点”落在面内部，
# 和眼球表面的真实前后关系对不上），改用“眼球正前方的锥形”判定——
#   1. 面中心在 XZ（水平/竖直，朝向轴是 -Y）方向离眼球中心的距离 <= CUT_XZ_MULT 倍眼球半径
#      （这就是“正对着眼球”，不是眼睑/眉毛那种偏到一边的面）
#   2. 面中心的 Y 比眼球中心的 Y 更靠前（更负），且前探不超过 CUT_Y_MULT 倍眼球半径
#      （只删盖住眼球的面，不删眼球后面或离得太远的面）
AI = arm.matrix_world.inverted()
CUT_XZ_MULT = float(os.environ.get('CUT_XZ_MULT', 0.85))
CUT_Y_MULT = float(os.environ.get('CUT_Y_MULT', 4.0))
kill = set()
for side, c in EYEBALLS.items():
    xz_thresh = EYE_R * CUT_XZ_MULT
    y_thresh = EYE_R * CUT_Y_MULT
    hitcount = 0
    rows = []
    for f in bm.faces:
        verts_w = [MW @ v.co for v in f.verts]
        cx = sum(v.x for v in verts_w) / len(verts_w)
        cy = sum(v.y for v in verts_w) / len(verts_w)
        cz = sum(v.z for v in verts_w) / len(verts_w)
        xz = math.hypot(cx - c.x, cz - c.z)
        dy = cy - c.y   # negative = in front of eyeball centre (face towards -Y)
        rows.append((xz, dy))
        if xz <= xz_thresh and -y_thresh <= dy <= 0.0005:
            kill.add(f)
            hitcount += 1
    rows.sort(key=lambda t: t[0])
    log('eye', side, 'faces in final cut cone (xz<=%.2fxR, -%.2fxR<=dy<=0): %d' % (CUT_XZ_MULT, CUT_Y_MULT, hitcount),
        'closest 8 by xz(mm,dy_mm)=', [(round(x * 1000, 2), round(y * 1000, 2)) for x, y in rows[:8]])

if not kill:
    if os.environ.get('HOE_DIAG'):
        log('DIAG MODE: not raising despite 0 faces matched')
    else:
        raise SystemExit('HOE final cut window matched 0 faces after subdivision — widen CUT window or SUBDIV_ROUNDS')

# sanity: don't delete more than a small handful per eye (avoid runaway)
log('total faces to delete:', len(kill))
if len(kill) > 120:
    raise SystemExit('HOE too many faces matched (%d) — looks wrong, aborting without writing' % len(kill))

bmesh.ops.delete(bm, geom=list(kill), context='FACES_ONLY')
bm.verts.index_update()
bm.faces.ensure_lookup_table()
bm.verts.ensure_lookup_table()

# drop now-unused verts (no linked faces) to keep mesh clean; keep UVs/weights consistent since we rebuild from bmesh anyway
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')

bm.verts.ensure_lookup_table()
nverts1 = len(bm.verts)
log('after deletion: verts', nverts1, 'faces', len(bm.faces))

# ---------------------------------------------------------------- rebuild mesh + all 6 shape keys + vertex groups + UV
new_mesh = bpy.data.meshes.new(me.name + '_opened')
bm.to_mesh(new_mesh)
# bm.to_mesh() does not carry material *slots* (me.materials), only face.material_index values —
# copy the slot list across so polygons keep pointing at the same material (Material_2).
for m in me.materials:
    new_mesh.materials.append(m)

# shape keys: Basis from bm vert.co (local space); other keys from the float layers we carried through subdivide
new_mesh_obj_tmp = bpy.data.objects.new('tmp_opened', new_mesh)
sc.collection.objects.link(new_mesh_obj_tmp)
new_mesh_obj_tmp.shape_key_add(name='Basis', from_mix=False)
for i, v in enumerate(bm.verts):
    new_mesh.vertices[i].co = v.co  # already local-space Basis coords (bm came from local mesh, no transform applied)

for kn in KEY_NAMES:
    if kn == 'Basis':
        continue
    kb = new_mesh_obj_tmp.shape_key_add(name=kn, from_mix=False)
    lx, ly, lz = key_layers[kn]
    for i, v in enumerate(bm.verts):
        kb.data[i].co = Vector((v[lx], v[ly], v[lz]))

# vertex groups + weights
for g in used_groups:
    new_mesh_obj_tmp.vertex_groups.new(name=vgroups[g].name)
# any group not in used_groups but present on object (shouldn't be needed for untouched verts since those keep
# original index==orig_idx and we fall back below), we still need ALL groups for the whole mesh since many verts
# are untouched. Create remaining groups now:
existing_vg_names = set(vg.name for vg in new_mesh_obj_tmp.vertex_groups)
remaining_groups = [idx for idx in range(len(vgroups)) if vgroups[idx].name not in existing_vg_names]
for idx in remaining_groups:
    new_mesh_obj_tmp.vertex_groups.new(name=vgroups[idx].name)

name_to_vg = {vg.name: vg for vg in new_mesh_obj_tmp.vertex_groups}
wlayer_map = {g: wlayers[g] for g in used_groups}
for i, v in enumerate(bm.verts):
    orig = v[idx_layer]
    if orig != -1 and orig < nverts0:
        # untouched original vertex: copy exact original weights
        for g, w in weights0[orig].items():
            name_to_vg[vgroups[g].name].add([i], w, 'REPLACE')
    else:
        # new vertex from subdivision: use interpolated weight layers (only used_groups were carried)
        for g in used_groups:
            w = v[wlayer_map[g]]
            if w > 1e-6:
                name_to_vg[vgroups[g].name].add([i], w, 'REPLACE')

# UV: bm already has UVMap layer carried through subdivide_edges (built-in interpolation for custom data layers)
uv_new = new_mesh.uv_layers.get('UVMap')
if uv_new is None:
    raise SystemExit('HOE UVMap missing after rebuild')

# ---------------------------------------------------------------- swap objects in the scene
mo.name = mo.name + '_old'
new_mesh_obj_tmp.name = me.name.split('.')[0] if '.' not in me.name else me.name  # keep a sane name; exact match not required by validators
# Actually keep the ORIGINAL object name (important: downstream code / runtime may reference it) —
# simplest: delete old object, rename new one to the old name.
old_name = mo.name[:-4] if mo.name.endswith('_old') else mo.name
new_mesh_obj_tmp.name = old_name
new_mesh.name = me.name

new_mesh_obj_tmp.matrix_world = MW
new_mesh_obj_tmp.parent = mo.parent
new_mesh_obj_tmp.matrix_parent_inverse = mo.matrix_parent_inverse.copy()
# 上面设置 matrix_world 在设置 parent 之前算的是“无父情况下”的本地矩阵，父级一变就错位
# （现象：导出后头网格包围盒缩水到几毫米、带了奇怪的缩放旋转）。bmesh 数据本来就是
# me 的 local（mesh-space）坐标，没有做任何世界变换，所以新对象的本地矩阵应该和原对象
#完全一致，不需要用 matrix_world 反算——直接复制 matrix_basis（本地 loc/rot/scale）。
new_mesh_obj_tmp.matrix_basis = mo.matrix_basis.copy()
# re-add armature modifier + parent like the original
for mod in mo.modifiers:
    if mod.type == 'ARMATURE':
        nm = new_mesh_obj_tmp.modifiers.new('Armature', 'ARMATURE')
        nm.object = mod.object

bpy.data.objects.remove(mo, do_unlink=True)

log('rebuilt head mesh: verts', len(new_mesh.vertices), 'faces', len(new_mesh.polygons),
    'shape keys', [kb.name for kb in new_mesh.shape_keys.key_blocks])

# ---------------------------------------------------------------- export
log('objects before export:', [(o.name, o.type) for o in sc.objects])
bpy.ops.object.select_all(action='DESELECT')
for o in sc.objects:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, use_selection=True, export_apply=False)
log('wrote', OUT)
