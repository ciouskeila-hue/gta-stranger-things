# build_mike.py — Mike = MPFB (MakeHuman) boy body + Mixamo rig & weights + MakeHuman clothes,
#                 head (face + bowl-cut hair) taken from the Tripo v4 model and stitched onto the neck — same recipe as build_eleven.py.
#   blender -b --python tools/blender/build_mike.py -- <mike_v4_static.glb> <out.glb> [work_dir]
#   env: AGE HEIGHT (MakeHuman macros) · CUT_FRONT / CUT_BACK (neck cut above the narrowest neck, fraction of scan height)
#        OVER / SWRAP (overlap join, as Eleven) · REMESH=1 (voxel-shell the head first) · CLOTHES (comma list of .mhclo)
#
# Body, hands, feet, rig and skin weights come from MakeHuman's professionally rigged base mesh (CC0); clothes are MakeHuman
# assets fitted + weighted by MPFB (the body under them is masked away) — no hand-made weights, so nothing to tear.
# Only the head is Mike's own (Tripo) geometry + texture, weighted to Head with a soft blend into Neck.
# The v4 scan has no rig, so the neck is found geometrically (narrowest slice between shoulders and jaw) and the
# clothes are painted from the scan itself: his front centre line feet → neck (shoes, cargo pants, rugby stripes, white collar).
import bpy, bmesh, sys, os, math, json, time, importlib
import numpy as np
from mathutils import Vector, Matrix
from mathutils.kdtree import KDTree
from mathutils.bvhtree import BVHTree

t0 = time.time()
argv = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = os.path.abspath(argv[0]), os.path.abspath(argv[1])
WORK = os.path.abspath(argv[2]) if len(argv) > 2 else os.path.dirname(OUT)
os.makedirs(WORK, exist_ok=True)
log = lambda *a: print('MB', *a, f'[{time.time() - t0:.1f}s]', flush=True)

import addon_utils
addon_utils.enable('bl_ext.user_default.mpfb', default_set=True, persistent=False)
BASE = 'bl_ext.user_default.mpfb'
HS = importlib.import_module(BASE + '.services.humanservice').HumanService
TS = importlib.import_module(BASE + '.services.targetservice').TargetService
DATA = os.path.join(bpy.utils.extension_path_user(BASE), 'data')
log('mpfb data', DATA)

for o in list(bpy.data.objects): bpy.data.objects.remove(o)

# ---------------------------------------------------------------- 1) MakeHuman boy body (12)
# template: the plugin's own "child" phenotype (New Human panel: age = child = 0.1875, male); height = the plugin's own
# height slider, searched until the finished body (neck target included) stands TARGET_H tall (default: a bit taller than Eleven's 1.52)
AGE_TPL = float(os.environ.get('AGE', 0.1875))
TARGET_H = float(os.environ.get('TARGET_H', 1.55))
def _new_body(hv):
    macro = TS.get_default_macro_info_dict()
    macro.update({'gender': 1.0, 'age': AGE_TPL, 'muscle': 0.45, 'weight': 0.42, 'height': hv, 'proportions': 0.6, 'cupsize': 0.5, 'firmness': 0.5,
                  'race': {'asian': 0.04, 'caucasian': 0.92, 'african': 0.04}})
    return HS.create_human(mask_helpers=True, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
body = None
# neck: MakeHuman's own neck-length target, so the skin neck shows above the shirt collar (loaded before the rig and the
# clothes, so the joints and the collar are fitted to the longer neck)
NECK = float(os.environ.get('NECK', 0.55))
NECK_CIRC = float(os.environ.get('NECK_CIRC', 0.7))   # a 12-year-old's neck under a full Tripo jaw: thicker, so the ring matches without a step
# targets ship with the extension code (…/extensions/user_default/mpfb/data/targets), not in the user data dir
CODE_DATA = os.path.join(os.path.dirname(importlib.import_module(BASE).__file__), 'data')
TGT = next((d for d in (os.path.join(CODE_DATA, 'targets'), os.path.join(DATA, 'targets')) if os.path.isdir(os.path.join(d, 'neck'))), None)
log('targets dir', TGT)
def _neck(b):
    if NECK > 0 and TGT:
        for t_, w_ in (('measure-neck-height-incr', NECK), ('neck-scale-vert-incr', NECK * 0.5), ('measure-neck-circ-incr', NECK_CIRC)):
            tp = os.path.join(TGT, 'neck', t_ + '.target.gz')
            if os.path.exists(tp): TS.load_target(b, tp, weight=w_)
            else: log('neck target MISSING', tp)
def _height(b):
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get(); e = b.evaluated_get(dg); m = e.to_mesh()
    zs = [(b.matrix_world @ v.co).z for v in m.vertices]; e.to_mesh_clear()
    return max(zs) - min(zs)
def _build(hv):
    b = _new_body(hv); _neck(b); return b, _height(b)
body, h_ = _build(1.0)
hv = 1.0
if h_ <= TARGET_H:
    log('height slider maxed out at', round(h_, 3), 'm')
else:
    bpy.data.objects.remove(body); lo_h, hi_h = 0.0, 1.0
    for _ in range(8):
        mid = (lo_h + hi_h) / 2; b_, hm = _build(mid); bpy.data.objects.remove(b_)
        if hm < TARGET_H: lo_h = mid
        else: hi_h = mid
    hv = (lo_h + hi_h) / 2; body, h_ = _build(hv)
log('template child age', AGE_TPL, 'height slider', round(hv, 4), '->', round(h_, 3), 'm (target', TARGET_H, ')')
rig = HS.add_builtin_rig(body, 'mixamo', import_weights=True)
log('body', len(body.data.vertices), 'rig bones', len(rig.data.bones))
CLOTHES = os.environ.get('CLOTHES', 'clothes/male_casualsuit03/male_casualsuit03.mhclo,clothes/shoes02/shoes02.mhclo').split(',')
clothes = []
for rel in CLOTHES:
    p = os.path.join(DATA, rel)
    c = HS.add_mhclo_asset(p, body, asset_type='Clothes', subdiv_levels=0, material_type='MAKESKIN',
                           set_up_rigging=True, interpolate_weights=True, import_subrig=False, import_weights=True)
    clothes.append(c); log('clothes', c.name, len(c.data.vertices))

def sel_only(o):
    for x in bpy.context.selected_objects: x.select_set(False)
    o.select_set(True); bpy.context.view_layer.objects.active = o
def finalize(o):
    sel_only(o)
    if o.data.shape_keys: bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
    for m in list(o.modifiers):
        if m.type == 'ARMATURE': continue
        for a in o.modifiers:
            if a.type == 'ARMATURE': a.show_viewport = False
        try: bpy.ops.object.modifier_apply(modifier=m.name)
        except Exception as e: log('modifier apply failed', o.name, m.name, e); o.modifiers.remove(m)
    for a in o.modifiers:
        if a.type == 'ARMATURE': a.show_viewport = True
# full (unmasked) copy of the body: the clothes take their weights from the skin right under them (the skin never
# stretches in the tear scan; MPFB's per-vertex interpolated cloth weights do, at the crotch and the armpits)
# (tried: 1570 stretched tris over all clips vs 124 with MPFB's own weights + 30 smoothing passes — off by default)
CLOTH_FROM_BODY = os.environ.get('CLOTH_FROM_BODY', '0') == '1'
body_ref = None
if CLOTH_FROM_BODY:
    body_ref = body.copy(); body_ref.data = body.data.copy(); bpy.context.scene.collection.objects.link(body_ref)
    for m in list(body_ref.modifiers):
        if m.type == 'MASK': body_ref.modifiers.remove(m)
for o in [body] + clothes + ([body_ref] if body_ref else []): finalize(o)
if body_ref:
    for c in clothes:
        for g in body_ref.vertex_groups:
            if g.name.startswith('mixamorig') and g.name not in c.vertex_groups: c.vertex_groups.new(name=g.name)
        for g in list(c.vertex_groups):
            if g.name.startswith('mixamorig'): g.remove(list(range(len(c.data.vertices))))
        dt = c.modifiers.new('wt', 'DATA_TRANSFER'); dt.object = body_ref
        dt.use_vert_data = True; dt.data_types_verts = {'VGROUP_WEIGHTS'}; dt.vert_mapping = 'POLYINTERP_NEAREST'
        dt.layers_vgroup_select_src = 'ALL'; dt.layers_vgroup_select_dst = 'NAME'
        while c.modifiers[0] != dt: bpy.ops.object.modifier_move_up({'object': c}, modifier='wt') if False else c.modifiers.move(len(c.modifiers) - 1, 0)
        sel_only(c); bpy.ops.object.modifier_apply(modifier='wt')
        log('cloth weights from body skin', c.name)
    bpy.data.objects.remove(body_ref)
for g in ('HelperGeometry', 'JointCubes', 'helper-tights', 'helper-skirt', 'helper-hair'):
    vg = body.vertex_groups.get(g)
    if not vg: continue
    bm = bmesh.new(); bm.from_mesh(body.data); dl = bm.verts.layers.deform.active
    kill = [v for v in bm.verts if dl and vg.index in v[dl]]
    bmesh.ops.delete(bm, geom=kill, context='VERTS'); bm.to_mesh(body.data); bm.free()
log('finalized body verts', len(body.data.vertices))

# clothes weights: MPFB interpolates them from the body per vertex, so a triangle across the crotch (left leg / right leg)
# or under the arm (arm / spine) gets corners on different bones and stretches 2-3x when the legs split or the arm lifts
# (tear scan: every stretched triangle was on the suit, none on the skin or the head). Laplacian-smooth the suit's own
# weights over its surface (UV-seam duplicates welded for the neighbour graph) — bones are not touched.
from mathutils.kdtree import KDTree as _KD
def smooth_cloth_weights(c, iters, alpha=0.5):
    me_ = c.data; nv = len(me_.vertices)
    gidx = {g.index: k for k, g in enumerate(c.vertex_groups)}
    if not gidx or nv == 0: return
    W = np.zeros((nv, len(gidx)), np.float32)
    for v in me_.vertices:
        for x in v.groups:
            if x.group in gidx: W[v.index, gidx[x.group]] = x.weight
    nb = [set() for _ in range(nv)]
    for e in me_.edges:
        a_, b_ = e.vertices; nb[a_].add(b_); nb[b_].add(a_)
    kd = _KD(nv)
    for v in me_.vertices: kd.insert(v.co, v.index)
    kd.balance()
    for v in me_.vertices:
        for _, j, _ in kd.find_range(v.co, 1e-5):
            if j != v.index: nb[v.index].add(j)
    deg = np.array([max(1, len(s)) for s in nb], np.float32)
    rows = np.concatenate([np.full(len(s), i) for i, s in enumerate(nb) if s]).astype(np.int64)
    cols = np.concatenate([np.fromiter(s, np.int64) for s in nb if s])
    for _ in range(iters):
        acc = np.zeros_like(W); np.add.at(acc, rows, W[cols])
        W = (1 - alpha) * W + alpha * acc / deg[:, None]
    W[W < 1e-3] = 0; W /= np.maximum(W.sum(1, keepdims=True), 1e-6)
    inv = {k: g for g, k in gidx.items()}
    for k in range(W.shape[1]):
        vg = c.vertex_groups[inv[k]]
        nz = np.nonzero(W[:, k])[0]
        vg.remove(list(range(nv)))
        for i in nz: vg.add([int(i)], float(W[i, k]), 'REPLACE')
CLOTH_SMOOTH = int(os.environ.get('CLOTH_SMOOTH', 30))   # tear scan totals: 0 → ~800, 12 → 181, 30 → 124, 60 → 158
for c in clothes:
    if CLOTH_SMOOTH > 0: smooth_cloth_weights(c, CLOTH_SMOOTH); log('cloth weights smoothed', c.name, CLOTH_SMOOTH, 'iters')

RW = rig.matrix_world
def RJ(n): return RW @ rig.data.bones['mixamorig:' + n].head_local
MW = body.matrix_world; MWi = MW.inverted()
mpN, mpH = RJ('Neck'), RJ('Head')
vsB = [MW @ v.co for v in body.data.vertices]
mpTop = max(v.z for v in vsB); mpFeet = min(v.z for v in vsB)
log('mpfb height', round(mpTop - mpFeet, 3), 'neck', [round(x, 3) for x in mpN], 'head', [round(x, 3) for x in mpH])

# ---------------------------------------------------------------- 2) Mike v4 scan: stand him up facing -Y, pelvis on the axis, soles at z=0
before = set(o.name for o in bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=SRC, merge_vertices=True)
newm = [o for o in bpy.data.objects if o.name not in before and o.type == 'MESH']
for x in bpy.context.selected_objects: x.select_set(False)
for o in newm: o.select_set(True)
bpy.context.view_layer.objects.active = newm[0]
if len(newm) > 1: bpy.ops.object.join()
el = bpy.context.view_layer.objects.active
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
for o in list(bpy.data.objects):
    if o.name not in before and o is not el: bpy.data.objects.remove(o)
eme = el.data
def coords():
    a = np.empty(len(eme.vertices) * 3, np.float32); eme.vertices.foreach_get('co', a); return a.reshape(-1, 3)
EV = coords()
z0 = float(EV[:, 2].min()); HE = float(EV[:, 2].max()) - z0
def band_ctr(a, b):
    m = (EV[:, 2] >= z0 + a * HE) & (EV[:, 2] <= z0 + b * HE); return EV[m].mean(0)
sole = band_ctr(0, 0.025); ank = band_ctr(0.06, 0.10)           # sole centre sits in front of the ankle → toes direction
fs = sole - ank; ang = math.atan2(-1, 0) - math.atan2(float(fs[1]), float(fs[0]))
pel = band_ctr(0.35, 0.55)
eme.transform(Matrix.Rotation(ang, 4, 'Z') @ Matrix.Translation((-float(pel[0]), -float(pel[1]), -z0)))
eme.update()
EV = coords()
log('scan verts', len(eme.vertices), 'height', round(HE, 4), 'turned', round(math.degrees(ang), 1), 'deg to face -Y')
# narrowest neck slice between the shoulders and the jaw
best = None
r_ax = np.hypot(EV[:, 0], EV[:, 1])
for k in range(90):
    z = HE * (0.74 + k * 0.0025)
    m = (np.abs(EV[:, 2] - z) < HE * 0.004) & (r_ax < HE * 0.09)
    if m.sum() < 12: continue
    P = EV[m]; c = P.mean(0); r = float(np.hypot(P[:, 0] - c[0], P[:, 1] - c[1]).mean())
    if best is None or r < best[0]: best = (r, z, c)
zneck = best[1]
elN = Vector((float(best[2][0]), float(best[2][1]), zneck))
elH = elN + Vector((0, 0, 0.05 * HE))                          # (log only — the scan has no head joint)
elFeet, elTop = 0.0, HE
S = (mpTop - mpFeet) / (elTop - elFeet)                        # keep Mike's own head-to-body proportion
ME = Matrix.Identity(4)
log('scan neck: narrowest at z', round(zneck, 4), '(', round(zneck / HE, 3), 'of height) r', round(best[0], 4), 'scale', round(S, 4))
eb = bmesh.new(); eb.from_mesh(eme)
nv_ = len(eb.verts); bmesh.ops.remove_doubles(eb, verts=eb.verts[:], dist=6e-5)
log('welded head verts', nv_ - len(eb.verts))
eb.verts.ensure_lookup_table()
# tilted cut: just above the narrowest neck at the front (under the chin), a bit higher at the back (nape)
ZF = zneck + float(os.environ.get('CUT_FRONT', 0.004)) * HE
ZB = zneck + float(os.environ.get('CUT_BACK', 0.018)) * HE
band = [v.co for v in eb.verts if abs(v.co.z - (ZF + ZB) / 2) < 0.004 * HE and math.hypot(v.co.x - elN.x, v.co.y - elN.y) < 0.06 * HE]
yF = min(p.y for p in band); yB = max(p.y for p in band); yc = (yF + yB) / 2
K = (ZB - ZF) / max(1e-4, yB - yF)
pn = Vector((0, -K, 1)).normalized()
pc = Vector((0, yc, (ZF + ZB) / 2))
if os.environ.get('REMESH'):
    raw_bm = bmesh.new(); raw_bm.from_mesh(eme)
    bmesh.ops.bisect_plane(raw_bm, geom=raw_bm.verts[:] + raw_bm.edges[:] + raw_bm.faces[:], plane_co=pc, plane_no=pn, clear_inner=True, dist=1e-7)
    bmesh.ops.delete(raw_bm, geom=[v for v in raw_bm.verts if not v.link_faces], context='VERTS')
    raw_me = bpy.data.meshes.new('head_raw'); raw_bm.to_mesh(raw_me); raw_bm.free()
    for m in eme.materials: raw_me.materials.append(m)
    head_raw = bpy.data.objects.new('head_raw', raw_me); bpy.context.collection.objects.link(head_raw)
    vox_me = raw_me.copy(); head_vox = bpy.data.objects.new('head_vox', vox_me); bpy.context.collection.objects.link(head_vox)
    sel_only(head_vox)
    vox_me.remesh_voxel_size = float(os.environ.get('VOX', 0.0015)) / S; vox_me.use_remesh_fix_poles = True; vox_me.use_remesh_preserve_volume = True
    bpy.ops.object.voxel_remesh()
    log('head voxel remesh faces', len(vox_me.polygons))
    vb = bmesh.new(); vb.from_mesh(vox_me); vb.normal_update()
    VX = vox_me.remesh_voxel_size
    cap = [f for f in vb.faces if all(abs((v.co - pc).dot(pn)) < 1.6 * VX for v in f.verts) and f.normal.dot(pn) < -0.5]
    bmesh.ops.delete(vb, geom=cap, context='FACES_ONLY')
    bmesh.ops.delete(vb, geom=[v for v in vb.verts if not v.link_faces], context='VERTS')
    vb.to_mesh(vox_me); vb.free()
    for p_ in vox_me.polygons: p_.use_smooth = True
    sel_only(head_vox)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004, area_weight=0.0, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    BAKE = int(os.environ.get('BAKE', 2048))
    head_img = bpy.data.images.new('mike_head', BAKE, BAKE, alpha=False)
    bm_mat = bpy.data.materials.new('head_bake'); bm_mat.use_nodes = True
    tn = bm_mat.node_tree.nodes.new('ShaderNodeTexImage'); tn.image = head_img; bm_mat.node_tree.nodes.active = tn
    vox_me.materials.clear(); vox_me.materials.append(bm_mat)
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 4
    sc.render.bake.use_selected_to_active = True; sc.render.bake.cage_extrusion = 0.0015 / S; sc.render.bake.max_ray_distance = 0.006 / S
    sc.render.bake.margin = 8; sc.render.bake.use_pass_direct = False; sc.render.bake.use_pass_indirect = False; sc.render.bake.use_pass_color = True
    for x in bpy.context.selected_objects: x.select_set(False)
    head_raw.select_set(True); head_vox.select_set(True); bpy.context.view_layer.objects.active = head_vox
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'})
    head_img.filepath_raw = os.path.join(WORK, 'mike_head.png'); head_img.file_format = 'PNG'; head_img.save()
    bpy.data.objects.remove(head_raw)
    eb.free(); eb = bmesh.new(); eb.from_mesh(vox_me)
else:
    bmesh.ops.bisect_plane(eb, geom=eb.verts[:] + eb.edges[:] + eb.faces[:], plane_co=pc, plane_no=pn, clear_inner=True, dist=1e-7)
    bmesh.ops.delete(eb, geom=[v for v in eb.verts if not v.link_faces], context='VERTS')
    bm_mat = eme.materials[0]; head_img = None
log('tilted cut front z', round(ZF, 4), 'back z', round(ZB, 4), 'slope', round(K, 3))
# keep the head shell; inner layers / shards the cut left behind go
eb.verts.ensure_lookup_table()
comp = {}; cid = 0
for v0 in eb.verts:
    if v0 in comp: continue
    stack = [v0]; comp[v0] = cid
    while stack:
        v = stack.pop()
        for e in v.link_edges:
            w = e.other_vert(v)
            if w not in comp: comp[w] = cid; stack.append(w)
    cid += 1
cnt = {}
for v, c in comp.items(): cnt[c] = cnt.get(c, 0) + 1
bestc = max(cnt, key=cnt.get)
topz = {}
for v, c in comp.items(): topz[c] = max(topz.get(c, -1e9), (v.co - pc).dot(pn))
keep = {c for c in cnt if c == bestc or cnt[c] >= 40 or topz[c] > 0.03 * HE}
bmesh.ops.delete(eb, geom=[v for v in eb.verts if comp[v] not in keep], context='VERTS')
log('head components', cid, 'kept', len(keep), 'verts', sum(cnt[c] for c in keep))
def loops_of(bm):
    bnd = {e for e in bm.edges if e.is_boundary}; out = []
    while bnd:
        e = bnd.pop(); loop = [e.verts[0], e.verts[1]]
        while True:
            first = loop[0]
            cand = [x for x in first.link_edges if x in bnd]
            if not cand: break
            nx = cand[0]; bnd.discard(nx); w = nx.other_vert(first)
            if w is loop[-1]: break
            loop.insert(0, w)
        while True:
            last = loop[-1]
            cand = [x for x in last.link_edges if x in bnd]
            if not cand: break
            nxt = min(cand, key=lambda x: (x.other_vert(last).co - loop[-2].co).length * -1)
            bnd.discard(nxt); w = nxt.other_vert(last)
            if w is loop[0]: break
            loop.append(w)
        out.append(loop)
    return out
on_plane = lambda v: abs((v.co - pc).dot(pn)) < 2e-4
allL = loops_of(eb)
eloops = [L for L in allL if sum(on_plane(v) for v in L) > 0.6 * len(L) and len(L) > 8]
def mean_r(L):
    c = sum((v.co for v in L), Vector()) / len(L); return sum(math.hypot(v.co.x - c.x, v.co.y - c.y) for v in L) / len(L)
eloops.sort(key=lambda L: -mean_r(L) * len(L) ** 0.25)
bv = [v for v in eb.verts if v.is_boundary and on_plane(v)]
c0 = sum((v.co for v in bv), Vector()) / max(1, len(bv))
NB = 160; binsv = [None] * NB
for v in bv:
    a_ = math.atan2(v.co.y - c0.y, v.co.x - c0.x); r_ = math.hypot(v.co.x - c0.x, v.co.y - c0.y); k = int((a_ + math.pi) / (2 * math.pi) * NB) % NB
    if binsv[k] is None or r_ > binsv[k][0]: binsv[k] = (r_, v)
ring = [x[1] for x in binsv if x]
rs = sorted(x[0] for x in binsv if x); rmed = rs[len(rs) // 2]
ring = [v for v in ring if math.hypot(v.co.x - c0.x, v.co.y - c0.y) > 0.7 * rmed]
log('outer ring verts', len(ring), 'of', len(bv), 'boundary-on-plane; median r', round(rmed * S, 4))
for L in eloops[1:]:
    es = [e for v in L for e in v.link_edges if e.is_boundary]
    if es: bmesh.ops.holes_fill(eb, edges=list(set(es)), sides=0)
cE = sum((v.co for v in ring), Vector()) / len(ring)
rE = mean_r(ring)
log('mike ring', len(ring), 'r', round(rE * S, 4), 'z range', round(min(v.co.z for v in ring), 4), round(max(v.co.z for v in ring), 4))

# ---------------------------------------------------------------- 3) where to cut the MakeHuman neck: where its radius matches the ring
def mp_neck(z):
    band = [p for p in vsB if abs(p.z - z) < 0.004 and math.hypot(p.x - mpN.x, p.y - mpN.y) < 0.085]
    if len(band) < 6: return None
    c = sum(band, Vector()) / len(band)
    return c, sum(math.hypot(p.x - c.x, p.y - c.y) for p in band) / len(band)
want = rE * S
# the shirt collar top on the MakeHuman neck: the seam (and Mike's chin) must sit ABOVE it, or the collar swallows the neck
_SV = [clothes[0].matrix_world @ v.co for v in clothes[0].data.vertices]
_cz = [p.z for p in _SV if math.hypot(p.x - mpN.x, p.y - mpN.y) < 0.08 and p.z > mpN.z - 0.1]
collar_top = max(_cz) if _cz else mpN.z
ZMIN = collar_top + float(os.environ.get('NECK_SHOW', 0.004))
log('collar top', round(collar_top, 4), 'seam must be above', round(ZMIN, 4), 'mpfb head joint', round(mpH.z, 4))
zcm = None; bestd = 1e9
for k in range(0, 60):
    z = mpN.z - 0.03 + k * 0.002
    if z < ZMIN or z > mpH.z - 0.03: continue
    r = mp_neck(z)
    if r and abs(r[1] - want) < bestd: bestd = abs(r[1] - want); zcm = z
zcm = zcm or mpN.z
cM, rM = mp_neck(zcm)
GAP = 0.004
off = Vector((cM.x, cM.y, zcm)) + pn * GAP - cE * S
for v in eb.verts: v.co = v.co * S + off
headJ = elH * S + off
log('mpfb cut z', round(zcm, 4), 'mpfb r', round(rM, 4), 'want', round(want, 4), 'scan head lands at', [round(x, 3) for x in headJ], 'mpfb head joint', [round(x, 3) for x in mpH])
# ---------------------------------------------------------------- 4) skin-tight overlap join (no bridge)
OVER = float(os.environ.get('OVER', 0.016))
bb = bmesh.new(); bb.from_mesh(body.data)
for v in bb.verts: v.co = MW @ v.co
pcM = Vector((cM.x, cM.y, zcm)) + pn * (GAP + OVER); pnM = pn.copy()
headside = [f for f in bb.faces if (f.calc_center_median() - pcM).dot(pnM) > -0.01 and f.calc_center_median().z > mpN.z - 0.02]
bmesh.ops.bisect_plane(bb, geom=list({v for f in headside for v in f.verts}) + list({e for f in headside for e in f.edges}) + headside, plane_co=pcM, plane_no=pnM, clear_outer=True, dist=1e-6)
bmesh.ops.delete(bb, geom=[v for v in bb.verts if not v.link_faces], context='VERTS')
bb.normal_update()
neckF = [f for f in bb.faces if (f.calc_center_median() - pcM).dot(pnM) > -(OVER + GAP + 0.03)]
nverts = list({v for f in neckF for v in f.verts}); nidx = {v: i for i, v in enumerate(nverts)}
bvh = BVHTree.FromPolygons([v.co.copy() for v in nverts], [[nidx[v] for v in f.verts] for f in neckF])
for v in nverts:
    d = (v.co - (Vector((cM.x, cM.y, zcm)) + pn * GAP)).dot(pn)
    if d > -0.002:
        k = min(1.0, (d + 0.002) / 0.006)
        rad = Vector((v.co.x - cM.x, v.co.y - cM.y, 0))
        if rad.length > 1e-6: v.co -= rad.normalized() * 0.0016 * k
uvB = bb.loops.layers.uv.active or bb.loops.layers.uv.new('UVMap')
dlB = bb.verts.layers.deform.verify()
uvE = eb.loops.layers.uv.active
body.data.materials.clear()
body.data.materials.append(bpy.data.materials.new('skin_tmp'))
for f in bb.faces: f.material_index = 0
mat_skin_idx = 0
body.data.materials.append(bm_mat)
mat_head_idx = len(body.data.materials) - 1
bmesh.ops.recalc_face_normals(eb, faces=eb.faces[:])
eb.normal_update(); flipped = 0
for f in eb.faces:
    nb = [g for e in f.edges for g in e.link_faces if g is not f]
    if len(nb) >= 2 and sum(1 for g in nb if g.normal.dot(f.normal) < -0.2) >= max(2, len(nb) - 1):
        f.normal_flip(); flipped += 1
eb.normal_update()
log('head faces flipped to agree with neighbours', flipped)
vmap = {}
for v in eb.verts: vmap[v] = bb.verts.new(v.co)
skipped = 0
for f in eb.faces:
    try: nf = bb.faces.new([vmap[v] for v in f.verts])
    except ValueError: skipped += 1; continue
    nf.material_index = mat_head_idx; nf.smooth = True
    for l, lo in zip(nf.loops, f.loops): l[uvB].uv = lo[uvE].uv
bb.verts.ensure_lookup_table()
ringz = zcm + GAP
p0 = Vector((cM.x, cM.y, zcm)) + pn * GAP
SW = float(os.environ.get('SWRAP', 0.014))
gH = body.vertex_groups.get('mixamorig:Head') or body.vertex_groups.new(name='mixamorig:Head')
kdN = KDTree(len(nverts)); [kdN.insert(v.co, i) for i, v in enumerate(nverts)]; kdN.balance()
wrapped = 0
for v in vmap.values():
    h = (v.co - p0).dot(pn)
    if h < SW:
        loc, nrm, idx_, dist = bvh.find_nearest(v.co)
        if loc is not None:
            k = 1.0 - max(0.0, h) / SW; k = k * k * (3 - 2 * k)
            tgt = loc + nrm.normalized() * 0.0009
            v.co = v.co.lerp(tgt, k); wrapped += 1
    # weights: MakeHuman neck weights at the bottom, fading into the Head bone (hair / face ride the head rigidly)
    t = max(0.0, min(1.0, (h - 0.004) / 0.03)); t = t * t * (3 - 2 * t)
    _, ki, _ = kdN.find(v.co); base = dict(nverts[ki][dlB])
    v[dlB].clear()
    for gi, w in base.items():
        if (1 - t) * w > 1e-3: v[dlB][gi] = (1 - t) * w
    v[dlB][gH.index] = v[dlB].get(gH.index, 0) + t
    s = sum(v[dlB].values()) or 1
    for gi in list(v[dlB].keys()): v[dlB][gi] = v[dlB][gi] / s
pair_head, pair_skin = [], []
for ev, v in vmap.items():
    h = (v.co - p0).dot(pn)
    if 0.002 < h < SW and ev.link_loops:
        _, ki, _ = kdN.find(v.co); mv = nverts[ki]
        ml = next((l for l in mv.link_loops if l.face.material_index == mat_skin_idx), None)
        if ml is None: continue
        pair_head.append(tuple(ev.link_loops[0][uvE].uv)); pair_skin.append(tuple(ml[uvB].uv))
log('colour pairs', len(pair_head), 'faces skipped (duplicates)', skipped, 'wrapped', wrapped)
for v in bb.verts: v.co = MWi @ v.co
bb.normal_update(); bb.to_mesh(body.data); bb.free(); eb.free()
body.data.update()
log('stitched body verts', len(body.data.vertices), 'faces', len(body.data.polygons))

# ---------------------------------------------------------------- 6) materials (plain PBR, exportable, colour-matched)
def load_img(p): return bpy.data.images.load(p, check_existing=True)
def px_avg(im, uvs):
    W, H = im.size; P = im.pixels[:]
    acc = [0, 0, 0]; n = 0
    for u, v in uvs:
        x = min(W - 1, max(0, int((u % 1) * W))); y = min(H - 1, max(0, int((v % 1) * H))); k = (y * W + x) * 4
        acc[0] += P[k]; acc[1] += P[k + 1]; acc[2] += P[k + 2]; n += 1
    return [a / max(1, n) for a in acc]
me = body.data; uvl = me.uv_layers.active.data
skin_uvs, head_uvs = [], []
for p in me.polygons:
    zc_ = (MW @ p.center).z
    if p.material_index == mat_head_idx and ringz + 0.016 < zc_ < ringz + 0.028: head_uvs += [tuple(uvl[li].uv) for li in p.loop_indices]
    if p.material_index == mat_skin_idx and zcm - 0.04 < zc_ < zcm - 0.004: skin_uvs += [tuple(uvl[li].uv) for li in p.loop_indices]
elimg = next(n.image for n in eme.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE' and n.image and 'olor' in n.image.name)
head_tex = head_img
sk_dir = os.path.join(DATA, 'skins', os.environ.get('SKIN', 'young_caucasian_male'))
sk_file = next(f for f in sorted(os.listdir(sk_dir)) if 'diffuse' in f.lower() and f.lower().endswith('.png'))
skin_src = load_img(os.path.join(sk_dir, sk_file))
tgt = px_avg(head_tex or elimg, pair_head or head_uvs); src = px_avg(skin_src, skin_uvs or pair_skin)
# the scan's under-chin neck is in its own baked shadow (≈0.25) — matching the whole body to it made the hands brown.
# Take the body tone from the lit side of his face/neck instead (bright 80th percentile of the head texels near the ring);
# the dark under-chin tone is matched locally by the seam vertex colours below.
_im = head_tex or elimg; _W, _H = _im.size; _P = np.array(_im.pixels[:], np.float32).reshape(_H, _W, 4)
_s = np.array([_P[min(_H - 1, int((v % 1) * _H)), min(_W - 1, int((u % 1) * _W)), :3] for u, v in (pair_head or head_uvs)], np.float32)
_l = _s @ np.array([0.3, 0.59, 0.11], np.float32)
tgt = list(_s[_l >= np.percentile(_l, 80)].mean(0))
# better: his cheeks (front of the face, either side of the nose) — the under-chin ring is shadowed and greyish,
# matching the body to it made the neck / V-neck / hands look grey next to the warm face
_EV = coords(); _nl = len(eme.loops)
_lvi = np.empty(_nl, np.int32); eme.loops.foreach_get('vertex_index', _lvi)
_luv = np.empty(_nl * 2, np.float32); eme.uv_layers.active.data.foreach_get('uv', _luv); _luv = _luv.reshape(-1, 2)
_EUV = np.zeros((len(eme.vertices), 2), np.float32); _EUV[_lvi] = _luv
_band = (_EV[:, 2] > cE.z + 0.035 * HE) & (_EV[:, 2] < cE.z + 0.07 * HE) & (np.abs(_EV[:, 0] - cE.x) > 0.012 * HE) & (np.abs(_EV[:, 0] - cE.x) < 0.04 * HE)
if _band.sum() > 30:
    _yf = _EV[_band, 1]; _f = _yf < _yf.min() + 0.02 * HE
    _uv = _EUV[_band][_f]
    _cs = _P[np.clip((_uv[:, 1] % 1) * _H, 0, _H - 1).astype(int), np.clip((_uv[:, 0] % 1) * _W, 0, _W - 1).astype(int), :3]
    tgt = list(np.median(_cs, 0)); log('skin target from cheeks', len(_cs), 'texels', [round(float(x), 3) for x in tgt])
fac = [max(0.4, min(2.2, t / max(1e-4, s))) for t, s in zip(tgt, src)]
log('skin', sk_file, 'match target', [round(x, 3) for x in tgt], 'src', [round(x, 3) for x in src], 'factor', [round(x, 3) for x in fac])
def recolor(src_im, name, fn, size=None):
    im = src_im.copy(); im.name = name
    if size and max(im.size) > size: im.scale(size, size)
    P = np.array(im.pixels[:], np.float32).reshape(-1, 4)
    P[:, 0], P[:, 1], P[:, 2] = fn(P[:, 0], P[:, 1], P[:, 2])
    im.pixels[:] = P.ravel()
    im.filepath_raw = os.path.join(WORK, name + '.png'); im.file_format = 'PNG'; im.save()
    return im
skin_im = recolor(skin_src, 'mike_skin', lambda r, g, b: (np.clip(r * fac[0], 0, 1), np.clip(g * fac[1], 0, 1), np.clip(b * fac[2], 0, 1)), 2048)
def pbr(name, im, rough, spec=0.35):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']; tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = im
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough
    if 'Specular IOR Level' in bsdf.inputs: bsdf.inputs['Specular IOR Level'].default_value = spec
    return m
me.materials[mat_skin_idx] = pbr('mike_skin', skin_im, 0.55, 0.4)
# local colour correction under the seam (vertex colours): MakeHuman neck -> exactly Mike's neck tone, fading out down the neck
SKW, SKH = skin_im.size
SKP = np.array(skin_im.pixels[:], dtype=np.float32).reshape(SKH, SKW, 4)
EIW, EIH = elimg.size; EIP = np.array(elimg.pixels[:], dtype=np.float32).reshape(EIH, EIW, 4)
def tex(P, W, H, uv):
    x = min(W - 1, max(0, int((uv[0] % 1) * W))); y = min(H - 1, max(0, int((uv[1] % 1) * H))); return P[y, x, :3]
vuv_s, vuv_h, vh = {}, {}, {}
for poly in me.polygons:
    for li in poly.loop_indices:
        vi = me.loops[li].vertex_index
        (vuv_h if poly.material_index == mat_head_idx else vuv_s).setdefault(vi, tuple(uvl[li].uv))
for v in me.vertices: vh[v.index] = ((MW @ v.co) - p0).dot(pn)
hv = [i for i in vuv_h if 0.003 < vh[i] < 0.022]
kdE = KDTree(len(hv)); [kdE.insert(MW @ me.vertices[i].co, k) for k, i in enumerate(hv)]; kdE.balance()
corr = {}
for i, uv in vuv_s.items():
    h = vh[i]
    if h < -0.075 or h > OVER + GAP + 0.003: continue
    _, k, _ = kdE.find(MW @ me.vertices[i].co)
    e = tex(EIP, EIW, EIH, vuv_h[hv[k]]); s = tex(SKP, SKW, SKH, uv)
    # the scan's under-chin skin is in baked shadow: copying its tone 1:1 turned the whole visible neck grey —
    # only nudge the hue/brightness a little towards it
    corr[i] = np.clip(e / np.maximum(s, 1e-3), 0.85, 1.12)
nbr = {i: set() for i in corr}
for ed in me.edges:
    a_, b_ = ed.vertices
    if a_ in corr and b_ in corr: nbr[a_].add(b_); nbr[b_].add(a_)
for _ in range(14):
    corr = {i: (c * 0.4 + 0.6 * sum((corr[j] for j in nbr[i]), np.zeros(3)) / len(nbr[i])) if nbr[i] else c for i, c in corr.items()}
col = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
for i in range(len(me.vertices)): col.data[i].color = (1, 1, 1, 1)
for i, c in corr.items():
    h = vh[i]; w = max(0.0, min(1.0, (h + 0.07) / 0.06)); w = w * w * (3 - 2 * w)
    cc = 1 + (c - 1) * w; col.data[i].color = (float(cc[0]), float(cc[1]), float(cc[2]), 1)
me.color_attributes.active_color = col
log('seam colour correction on', len(corr), 'verts')
me.materials[mat_head_idx] = pbr('mike_head', head_img or elimg, 0.6, 0.35)

# ---------------------------------------------------------------- 6b) clothes painted from Mike's own scan
#   the scan's front centre line, soles → neck: shoes, cargo pants, rugby stripes, white collar.
#   MakeHuman clothes texel → its 3D point → the same height on the scan (landmarks: soles, crotch, collar top);
#   sleeves by distance down the arm from the shoulder, so the stripes run round the arm; folds keep MakeHuman's AO.
EVn = coords()
nl = len(eme.loops); lvi = np.empty(nl, np.int32); eme.loops.foreach_get('vertex_index', lvi)
luv = np.empty(nl * 2, np.float32); eme.uv_layers.active.data.foreach_get('uv', luv); luv = luv.reshape(-1, 2)
EUV = np.zeros((len(eme.vertices), 2), np.float32); EUV[lvi] = luv
ztop = cE.z + 0.03 * HE; NBp = 600
edges = np.linspace(0.0, ztop, NBp + 1)
front = np.abs(EVn[:, 0]) < 0.10 * HE
prof = np.full((NBp, 3), np.nan, np.float32)
bi = np.floor(EVn[:, 2] / ztop * NBp).astype(int)
for b in range(NBp):
    m = front & (bi == b)
    if not m.any(): continue
    ys = EVn[m, 1]; f = ys < ys.min() + 0.008 * HE
    uv = EUV[m][f]
    px = np.clip((uv[:, 0] % 1.0) * EIW, 0, EIW - 1).astype(int); py = np.clip((uv[:, 1] % 1.0) * EIH, 0, EIH - 1).astype(int)
    prof[b] = EIP[py, px, :3].mean(0)
zb = (edges[:-1] + edges[1:]) / 2
for ch in range(3):
    ok = ~np.isnan(prof[:, ch]); prof[:, ch] = np.interp(zb, zb[ok], prof[ok, ch])
k3 = np.array([0.25, 0.5, 0.25], np.float32)
prof = np.stack([np.convolve(np.pad(prof[:, ch], 1, mode='edge'), k3, 'valid') for ch in range(3)], 1)
prof_at = lambda z: prof[np.clip((np.asarray(z) / ztop * NBp).astype(int), 0, NBp - 1)]
cen = np.abs(EVn[:, 0]) < 0.008 * HE
hist, _ = np.histogram(EVn[cen, 2], bins=edges)
b0, b1 = int(0.30 * HE / ztop * NBp), int(0.62 * HE / ztop * NBp)
crotch_v = next((float(edges[b]) for b in range(b0, b1) if hist[b:b + 5].min() > 0), 0.47 * HE)
skin_c = prof_at(cE.z + 0.004 * HE)
col_v = cE.z
for z in np.arange(cE.z, cE.z - 0.12 * HE, -ztop / NBp):
    if np.linalg.norm(prof_at(z) - skin_c) > 0.12: col_v = float(z); break
shoulder_v = col_v - 0.05 * HE
log('scan landmarks: crotch', round(crotch_v, 3), 'collar top', round(col_v, 3), 'cut ring', round(cE.z, 3), 'height', round(HE, 3))
np.save(os.path.join(WORK, 'mike_profile.npy'), prof)
suit = clothes[0]
SV = np.array([tuple(suit.matrix_world @ v.co) for v in suit.data.vertices], np.float32)
hM = mpTop - mpFeet
m_ = (np.abs(SV[:, 0] - mpN.x) < 0.008) & (SV[:, 2] > mpFeet + 0.3 * hM) & (SV[:, 2] < mpFeet + 0.6 * hM)
crotch_m = float(SV[m_, 2].min()) if m_.any() else RJ('LeftUpLeg').z - 0.04
m_ = (np.hypot(SV[:, 0] - mpN.x, SV[:, 1] - mpN.y) < 0.08) & (SV[:, 2] > mpN.z - 0.1)
col_m = float(SV[m_, 2].max()) if m_.any() else mpN.z
shL, shR = RJ('LeftArm'), RJ('RightArm')
dL = (RJ('LeftForeArm') - shL).normalized(); dR = (RJ('RightForeArm') - shR).normalized()
sh_x = (abs(shL.x - mpN.x) + abs(shR.x - mpN.x)) / 2
log('mpfb landmarks: crotch', round(crotch_m, 3), 'collar top', round(col_m, 3), 'shoulder x', round(sh_x, 3))
def colour_at(pos):
    x, y, z = pos[..., 0], pos[..., 1], pos[..., 2]
    zv = np.interp(z, [mpFeet, crotch_m, col_m], [0.0, crotch_v, col_v])
    # trouser legs stop above the scan's shoes (its laces / sock band read as a yellow stripe round the ankle)
    zv = np.where(z < crotch_m, np.maximum(zv, 0.10 * HE), zv)
    zv = np.where(z > col_m, col_v + (z - col_m) / S, zv)
    left = x > mpN.x
    sx = np.where(left, shL.x, shR.x); sy = np.where(left, shL.y, shR.y); sz = np.where(left, shL.z, shR.z)
    dx = np.where(left, dL.x, dR.x); dy = np.where(left, dL.y, dR.y); dz = np.where(left, dL.z, dR.z)
    d = (x - sx) * dx + (y - sy) * dy + (z - sz) * dz
    sleeve = (np.abs(x - mpN.x) > 0.92 * sh_x) & (z > crotch_m) & (d > 0)
    zs = np.maximum(shoulder_v - d / S, crotch_v + 0.25 * (col_v - crotch_v))
    return prof_at(np.where(sleeve, zs, zv))
def paint_uv(c, R):
    cm = c.data; cm.calc_loop_triangles(); uvd = cm.uv_layers.active.data
    Pw = np.array([tuple(c.matrix_world @ v.co) for v in cm.vertices], np.float32)
    acc = np.zeros((R, R, 3), np.float32); hit = np.zeros((R, R), bool)
    for lt in cm.loop_triangles:
        uv = np.array([tuple(uvd[li].uv) for li in lt.loops], np.float32) * R
        pw = Pw[list(lt.vertices)]
        x0, y0 = np.floor(uv.min(0)).astype(int); x1, y1 = np.ceil(uv.max(0)).astype(int)
        x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, R - 1), min(y1, R - 1)
        if x1 < x0 or y1 < y0: continue
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + 0.5, np.arange(y0, y1 + 1) + 0.5)
        (ax, ay), (bx, by), (cx_, cy_) = uv
        den = (by - cy_) * (ax - cx_) + (cx_ - bx) * (ay - cy_)
        if abs(den) < 1e-12: continue
        w0 = ((by - cy_) * (xs - cx_) + (cx_ - bx) * (ys - cy_)) / den
        w1 = ((cy_ - ay) * (xs - cx_) + (ax - cx_) * (ys - cy_)) / den
        w2 = 1 - w0 - w1
        m = (w0 >= -0.02) & (w1 >= -0.02) & (w2 >= -0.02)
        if not m.any(): continue
        pos = w0[..., None] * pw[0] + w1[..., None] * pw[1] + w2[..., None] * pw[2]
        colr = colour_at(pos)
        sub = acc[y0:y1 + 1, x0:x1 + 1]; sh = hit[y0:y1 + 1, x0:x1 + 1]
        sub[m] = colr[m]; sh[m] = True
    for _ in range(8):                                     # bleed past UV island edges (mip / bilinear seams)
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            sa = np.roll(acc, (dy, dx), (0, 1)); sh2 = np.roll(hit, (dy, dx), (0, 1))
            f = (~hit) & sh2; acc[f] = sa[f]; hit = hit | f
    return acc
def shade_map(rel, im, R):
    base = os.path.join(DATA, os.path.dirname(rel)); nm = os.path.splitext(os.path.basename(rel))[0]
    aop = os.path.join(base, nm + '_ao.png'); has_ao = os.path.exists(aop)
    src = load_img(aop) if has_ao else im
    if src is None: return np.ones((R, R), np.float32)
    a = np.array(src.pixels[:], np.float32).reshape(src.size[1], src.size[0], 4)
    yy, xx = np.mgrid[0:R, 0:R]; sy = yy * a.shape[0] // R; sx = xx * a.shape[1] // R
    lum = a[sy, sx, 0] * 0.3 + a[sy, sx, 1] * 0.59 + a[sy, sx, 2] * 0.11
    lo_, hi_ = (0.62, 1.05) if has_ao else (0.82, 1.04)
    return np.clip(lum / max(1e-3, float(np.percentile(lum, 70))), lo_, hi_)
for c, rel in zip(clothes, CLOTHES):
    m0 = c.material_slots[0].material if c.material_slots else None
    im = next((n.image for n in m0.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image), None) if m0 and m0.use_nodes else None
    shoe = 'shoe' in rel or 'boot' in rel
    R = 1024 if shoe else 2048
    colmap = paint_uv(c, R); sh = shade_map(rel, im, R)
    out = np.ones((R, R, 4), np.float32); out[..., :3] = np.clip(colmap * sh[..., None], 0, 1)
    nm = 'mike_' + os.path.splitext(os.path.basename(rel))[0]
    gim = bpy.data.images.new(nm, R, R, alpha=False); gim.pixels[:] = out.ravel()
    gim.filepath_raw = os.path.join(WORK, nm + '.png'); gim.file_format = 'PNG'; gim.save()
    mat = pbr(nm, gim, 0.6 if shoe else 0.88, 0.2)
    for slot in c.material_slots: slot.material = mat
    log('painted', nm, R)

# ---------------------------------------------------------------- 7) join clothes into the body, clean, export
bpy.data.objects.remove(el)
for c in clothes:
    ca = c.data.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    for i in range(len(c.data.vertices)): ca.data[i].color = (1, 1, 1, 1)
    c.data.color_attributes.active_color = ca
for c in clothes:
    for vg in c.vertex_groups:
        if not body.vertex_groups.get(vg.name): body.vertex_groups.new(name=vg.name)
sel_only(body)
for c in clothes: c.select_set(True)
bpy.ops.object.join()
bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
bpy.ops.object.vertex_group_limit_total(group_select_mode='BONE_DEFORM', limit=4)
bpy.ops.object.vertex_group_normalize_all(group_select_mode='BONE_DEFORM', lock_active=False)
bpy.ops.object.mode_set(mode='OBJECT')
for vg in list(body.vertex_groups):
    if not rig.data.bones.get(vg.name): body.vertex_groups.remove(vg)
body.name = 'mike'
log('final mesh verts', len(body.data.vertices), 'faces', len(body.data.polygons), 'materials', [m.name for m in body.data.materials])
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, 'mike_build.blend'))
for x in bpy.context.selected_objects: x.select_set(False)
rig.select_set(True); body.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_skins=True, export_animations=False,
                          export_morph=False, export_image_format='JPEG', export_jpeg_quality=90, export_yup=True, export_apply=False,
                          export_vertex_color='ACTIVE', export_active_vertex_color_when_no_material=True)
log('exported', OUT, round(os.path.getsize(OUT) / 1048576, 2), 'MB')

# ---------------------------------------------------------------- 8) check renders (rest pose)
sc = bpy.context.scene
sc.render.engine = 'BLENDER_WORKBENCH'; sc.display.shading.light = 'STUDIO'; sc.display.shading.color_type = 'TEXTURE'
sc.display.shading.show_backface_culling = False
sc.render.resolution_x = 480; sc.render.resolution_y = 640; sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 85
w_ = bpy.data.worlds.new('w'); sc.world = w_; w_.color = (0.2, 0.2, 0.22)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
def shoot(name, d, ctr, scale):
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = scale
    cam.location = ctr + d.normalized() * 4
    cam.rotation_euler = (ctr - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = os.path.join(WORK, f'mike_{name}.jpg'); bpy.ops.render.render(write_still=True)
mid = Vector((mpN.x, mpN.y, (mpTop + mpFeet) / 2))
shoot('front', Vector((0, -1, 0)), mid, hM * 1.12); shoot('side', Vector((1, 0, 0)), mid, hM * 1.12)
shoot('back', Vector((0, 1, 0)), mid, hM * 1.12); shoot('q34', Vector((0.7, -1, 0.1)), mid, hM * 1.12)
shoot('neck', Vector((0.5, -1, 0.15)), Vector((mpN.x, mpN.y, zcm + 0.03)), 0.32)
shoot('neck_back', Vector((-0.4, 1, 0.1)), Vector((mpN.x, mpN.y, zcm + 0.03)), 0.32)
log('DONE')
