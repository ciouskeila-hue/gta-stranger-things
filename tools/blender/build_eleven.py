# build_eleven.py — Eleven = MPFB (MakeHuman) child body template + Mixamo rig & weights + CC0 clothes,
#                   with the head (and face) taken from the original Eleven model and stitched onto the neck.
#   blender -b --python tools/blender/build_eleven.py -- <eleven_orig.glb> <out.glb> [work_dir]
#
# Body, hands, feet, rig and skin weights come from MakeHuman's professionally rigged base mesh (CC0),
# clothes are MakeHuman community assets (CC0) fitted and weighted by MPFB — no hand-made weights anywhere.
# Only the head is Eleven's own (Tripo) geometry + texture, weighted to Head with a soft blend into Neck.
import bpy, bmesh, sys, os, math, json, time, importlib
from mathutils import Vector
from mathutils.kdtree import KDTree

t0 = time.time()
argv = sys.argv[sys.argv.index('--') + 1:]
EL_IN, OUT = os.path.abspath(argv[0]), os.path.abspath(argv[1])
WORK = os.path.abspath(argv[2]) if len(argv) > 2 else os.path.dirname(OUT)
os.makedirs(WORK, exist_ok=True)
log = lambda *a: print('EB', *a, f'[{time.time() - t0:.1f}s]', flush=True)

import addon_utils
addon_utils.enable('bl_ext.user_default.mpfb', default_set=True, persistent=False)
BASE = 'bl_ext.user_default.mpfb'
HS = importlib.import_module(BASE + '.services.humanservice').HumanService
TS = importlib.import_module(BASE + '.services.targetservice').TargetService
DATA = os.path.join(bpy.utils.extension_path_user(BASE), 'data')
log('mpfb data', DATA)

for o in list(bpy.data.objects): bpy.data.objects.remove(o)

# ---------------------------------------------------------------- 1) MakeHuman child body
macro = TS.get_default_macro_info_dict()
macro.update({'gender': 0.0, 'age': float(os.environ.get('AGE', 0.225)), 'muscle': 0.42, 'weight': 0.40,
              'height': float(os.environ.get('HEIGHT', 0.62)), 'proportions': 0.62, 'cupsize': 0.0, 'firmness': 0.5,
              'race': {'asian': 0.04, 'caucasian': 0.92, 'african': 0.04}})
body = HS.create_human(mask_helpers=True, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
rig = HS.add_builtin_rig(body, 'mixamo', import_weights=True)
log('body', len(body.data.vertices), 'rig bones', len(rig.data.bones))
clothes = []
for rel in ['clothes/wdg_mycenaean_tunic/wdg_mycenaean_tunic.mhclo', 'clothes/toigo_ballet_flats/toigo_ballet_flats.mhclo']:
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
for o in [body] + clothes: finalize(o)
# leftover helper geometry (joint cubes etc.) that the mask did not cover
for g in ('HelperGeometry', 'JointCubes', 'helper-tights', 'helper-skirt', 'helper-hair'):
    vg = body.vertex_groups.get(g)
    if not vg: continue
    bm = bmesh.new(); bm.from_mesh(body.data); dl = bm.verts.layers.deform.active
    kill = [v for v in bm.verts if dl and vg.index in v[dl]]
    bmesh.ops.delete(bm, geom=kill, context='VERTS'); bm.to_mesh(body.data); bm.free()
log('finalized body verts', len(body.data.vertices))

RW = rig.matrix_world
def RJ(n): return RW @ rig.data.bones['mixamorig:' + n].head_local
MW = body.matrix_world; MWi = MW.inverted()
mpN, mpH = RJ('Neck'), RJ('Head')
vsB = [MW @ v.co for v in body.data.vertices]
mpTop = max(v.z for v in vsB); mpFeet = min(v.z for v in vsB)
log('mpfb height', round(mpTop - mpFeet, 3), 'neck', [round(x, 3) for x in mpN], 'head', [round(x, 3) for x in mpH])

# ---------------------------------------------------------------- 2) Eleven head piece
bpy.ops.import_scene.gltf(filepath=EL_IN, merge_vertices=True)
elArm = next(o for o in bpy.data.objects if o.type == 'ARMATURE' and o is not rig)
el = max((o for o in bpy.data.objects if o.type == 'MESH' and o.parent == elArm), key=lambda o: len(o.data.vertices))
for o in list(bpy.data.objects):
    if o.type == 'MESH' and o.parent is None and o is not body and o not in clothes: bpy.data.objects.remove(o)
EW = elArm.matrix_world
def EJ(n): return EW @ elArm.data.bones['mixamorig:' + n].head_local
elN, elH = EJ('Neck'), EJ('Head')
ME = el.matrix_world
elV = [ME @ v.co for v in el.data.vertices]
elTop = max(v.z for v in elV); elFeet = min(v.z for v in elV)
S = (mpTop - mpFeet) / (elTop - elFeet)                    # keep Eleven's own head-to-body proportion
ZC = elN.z + float(os.environ.get('CUTF', 0.38)) * (elH.z - elN.z)   # just above the gown collar, below the chin
log('eleven height', round(elTop - elFeet, 4), 'scale', round(S, 4), 'cut z', round(ZC, 4))
eb = bmesh.new(); eb.from_mesh(el.data)
for v in eb.verts: v.co = ME @ v.co
nv_ = len(eb.verts); bmesh.ops.remove_doubles(eb, verts=eb.verts[:], dist=6e-5)
log('welded head verts', nv_ - len(eb.verts))
eb.verts.ensure_lookup_table()
# tilted cut: just under the chin at the front, just above the gown collar at the back (measured with neck_map.py)
ZF = elN.z + float(os.environ.get('CUTF_FRONT', 0.31)) * (elH.z - elN.z)
ZB = elN.z + float(os.environ.get('CUTF_BACK', 0.62)) * (elH.z - elN.z)
band = [v.co for v in eb.verts if abs(v.co.z - (ZF + ZB) / 2) < 0.004 and math.hypot(v.co.x - elN.x, v.co.y - elN.y) < 0.07]
yF = min(p.y for p in band); yB = max(p.y for p in band); yc = (yF + yB) / 2
K = (ZB - ZF) / max(1e-4, yB - yF)
pn = Vector((0, -K, 1)).normalized()
pc = Vector((0, yc, (ZF + ZB) / 2))
if os.environ.get('REMESH'):
    # Tripo's neck is several overlapping layers (skin, collar inside, collar outside) — cutting it gives ragged,
    # non-manifold edges. So: take the head with some spare neck, voxel-remesh it into one clean watertight shell,
    # bake her texture onto it, and only then cut the neck with the plane.
    raw_bm = bmesh.new(); raw_bm.from_mesh(el.data)
    for v in raw_bm.verts: v.co = ME @ v.co
    bmesh.ops.bisect_plane(raw_bm, geom=raw_bm.verts[:] + raw_bm.edges[:] + raw_bm.faces[:], plane_co=pc, plane_no=pn, clear_inner=True, dist=1e-7)
    bmesh.ops.delete(raw_bm, geom=[v for v in raw_bm.verts if not v.link_faces], context='VERTS')
    raw_me = bpy.data.meshes.new('head_raw'); raw_bm.to_mesh(raw_me); raw_bm.free()
    for m in el.data.materials: raw_me.materials.append(m)
    head_raw = bpy.data.objects.new('head_raw', raw_me); bpy.context.collection.objects.link(head_raw)
    vox_me = raw_me.copy(); head_vox = bpy.data.objects.new('head_vox', vox_me); bpy.context.collection.objects.link(head_vox)
    sel_only(head_vox)
    vox_me.remesh_voxel_size = float(os.environ.get('VOX', 0.0015)); vox_me.use_remesh_fix_poles = True; vox_me.use_remesh_preserve_volume = True
    bpy.ops.object.voxel_remesh()
    log('head voxel remesh faces', len(vox_me.polygons))
    # (no collapse-decimate: it makes non-manifold edges that break the neck ring; voxel size sets the density)
    vb = bmesh.new(); vb.from_mesh(vox_me); vb.normal_update()
    # the remesh closed the cut with a flat cap: remove it (faces lying on the plane, facing down the neck) -> one clean rim
    VX = vox_me.remesh_voxel_size
    cap = [f for f in vb.faces if all(abs((v.co - pc).dot(pn)) < 1.6 * VX for v in f.verts) and f.normal.dot(pn) < -0.5]
    bmesh.ops.delete(vb, geom=cap, context='FACES_ONLY')
    bmesh.ops.delete(vb, geom=[v for v in vb.verts if not v.link_faces], context='VERTS')
    log('cap faces removed', len(cap))
    vb.to_mesh(vox_me); vb.free()
    for p_ in vox_me.polygons: p_.use_smooth = True
    log('head shell after cut faces', len(vox_me.polygons))
    # UVs + bake her colour onto the clean shell
    sel_only(head_vox)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004, area_weight=0.0, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    BAKE = int(os.environ.get('BAKE', 2048))
    head_img = bpy.data.images.new('eleven_head', BAKE, BAKE, alpha=False)
    bm_mat = bpy.data.materials.new('head_bake'); bm_mat.use_nodes = True
    tn = bm_mat.node_tree.nodes.new('ShaderNodeTexImage'); tn.image = head_img; bm_mat.node_tree.nodes.active = tn
    vox_me.materials.clear(); vox_me.materials.append(bm_mat)
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences; prefs.compute_device_type = 'CUDA'; prefs.get_devices()
        for d in prefs.devices: d.use = True
        sc.cycles.device = 'GPU'
    except Exception as e: log('gpu bake unavailable', e)
    sc.cycles.samples = 4
    sc.render.bake.use_selected_to_active = True; sc.render.bake.cage_extrusion = 0.0015; sc.render.bake.max_ray_distance = 0.006
    sc.render.bake.margin = 8; sc.render.bake.use_pass_direct = False; sc.render.bake.use_pass_indirect = False; sc.render.bake.use_pass_color = True
    for x in bpy.context.selected_objects: x.select_set(False)
    head_raw.select_set(True); head_vox.select_set(True); bpy.context.view_layer.objects.active = head_vox
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'})
    head_img.filepath_raw = os.path.join(WORK, 'eleven_head.png'); head_img.file_format = 'PNG'; head_img.save()
    log('head texture baked', BAKE)
    bpy.data.objects.remove(head_raw)
    eb.free(); eb = bmesh.new(); eb.from_mesh(vox_me)
else:
    # cut the original mesh with the plane; the outer neck skin is found per angle below (inner cloth layers stay hidden inside the neck)
    bmesh.ops.bisect_plane(eb, geom=eb.verts[:] + eb.edges[:] + eb.faces[:], plane_co=pc, plane_no=pn, clear_inner=True, dist=1e-7)
    bmesh.ops.delete(eb, geom=[v for v in eb.verts if not v.link_faces], context='VERTS')
    bm_mat = el.data.materials[0]; head_img = None
    class _V: remesh_voxel_size = 0.0004
    vox_me = _V()
log('tilted cut front z', round(ZF, 4), 'back z', round(ZB, 4), 'slope', round(K, 3))
# keep the biggest connected piece (the head shell); inner layers / shards the cut left behind go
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
best = max(cnt, key=cnt.get)
topz = {}
for v, c in comp.items(): topz[c] = max(topz.get(c, -1e9), (v.co - pc).dot(pn))
keep = {c for c in cnt if c == best or cnt[c] >= 40 or topz[c] > 0.03}
bmesh.ops.delete(eb, geom=[v for v in eb.verts if comp[v] not in keep], context='VERTS')
log('head components', cid, 'kept', len(keep), 'verts', sum(cnt[c] for c in keep))
# boundary loops (walk only along boundary edges, never jump across a non-manifold vertex twice)
def loops_of(bm):
    bnd = {e for e in bm.edges if e.is_boundary}; out = []
    while bnd:
        e = bnd.pop(); loop = [e.verts[0], e.verts[1]]; used = {e}
        # walk backwards from the first vertex too, so a broken walk still returns the whole chain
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
log('all boundary loops', sorted([(len(L), round(sum(on_plane(v) for v in L) / len(L), 2)) for L in allL], key=lambda x: -x[0])[:8])
eloops = [L for L in allL if sum(on_plane(v) for v in L) > 0.6 * len(L) and len(L) > 8]
def mean_r(L):
    c = sum((v.co for v in L), Vector()) / len(L); return sum(math.hypot(v.co.x - c.x, v.co.y - c.y) for v in L) / len(L)
eloops.sort(key=lambda L: -mean_r(L) * len(L) ** 0.25)
ring = eloops[0] if eloops else []
# outer neck skin: per angle bin, the boundary vertex on the plane farthest from the neck axis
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
log('eleven head piece verts', len(eb.verts), 'faces', len(eb.faces), 'cut loops', [(len(L), round(mean_r(L) * S, 3)) for L in eloops[:5]])
# fill the inner cut loops (cloth thickness layers) so nothing is open inside
for L in eloops[1:]:
    es = [e for v in L for e in v.link_edges if e.is_boundary]
    if es: bmesh.ops.holes_fill(eb, edges=list(set(es)), sides=0)
cE = sum((v.co for v in ring), Vector()) / len(ring)
rE = mean_r(ring)
log('eleven ring', len(ring), 'r', round(rE * S, 4), 'z range', round(min(v.co.z for v in ring), 4), round(max(v.co.z for v in ring), 4))

# ---------------------------------------------------------------- 3) where to cut the MakeHuman neck: where its radius matches the ring
def mp_neck(z):
    band = [p for p in vsB if abs(p.z - z) < 0.004 and math.hypot(p.x - mpN.x, p.y - mpN.y) < 0.085]
    if len(band) < 6: return None
    c = sum(band, Vector()) / len(band)
    return c, sum(math.hypot(p.x - c.x, p.y - c.y) for p in band) / len(band)
want = rE * S
zcm = None; bestd = 1e9
for k in range(0, 50):
    z = mpN.z - 0.03 + k * 0.002
    r = mp_neck(z)
    if r and abs(r[1] - want) < bestd: bestd = abs(r[1] - want); zcm = z
zcm = zcm or mpN.z
cM, rM = mp_neck(zcm)
GAP = 0.004
off = Vector((cM.x, cM.y, zcm)) + pn * GAP - cE * S
for v in eb.verts: v.co = v.co * S + off
headJ = elH * S + off
log('mpfb cut z', round(zcm, 4), 'mpfb r', round(rM, 4), 'want', round(want, 4), 'eleven head joint lands at', [round(x, 3) for x in headJ], 'mpfb head joint', [round(x, 3) for x in mpH])
# ---------------------------------------------------------------- 4) skin-tight overlap join (no bridge):
# the MakeHuman neck continues ~1.6 cm up INSIDE Eleven's neck; her lower neck edge is shrink-wrapped onto it,
# so there is no gap, no hole and no stretched strip — only a colour match to hide.
from mathutils.bvhtree import BVHTree
OVER = float(os.environ.get('OVER', 0.016))
bb = bmesh.new(); bb.from_mesh(body.data)
for v in bb.verts: v.co = MW @ v.co
pcM = Vector((cM.x, cM.y, zcm)) + pn * (GAP + OVER); pnM = pn.copy()
headside = [f for f in bb.faces if (f.calc_center_median() - pcM).dot(pnM) > -0.01 and f.calc_center_median().z > mpN.z - 0.02]
bmesh.ops.bisect_plane(bb, geom=list({v for f in headside for v in f.verts}) + list({e for f in headside for e in f.edges}) + headside, plane_co=pcM, plane_no=pnM, clear_outer=True, dist=1e-6)
bmesh.ops.delete(bb, geom=[v for v in bb.verts if not v.link_faces], context='VERTS')
bb.normal_update()
# MakeHuman neck surface (as it is now) for the shrink-wrap
neckF = [f for f in bb.faces if (f.calc_center_median() - pcM).dot(pnM) > -(OVER + GAP + 0.03)]
nverts = list({v for f in neckF for v in f.verts}); nidx = {v: i for i, v in enumerate(nverts)}
bvh = BVHTree.FromPolygons([v.co.copy() for v in nverts], [[nidx[v] for v in f.verts] for f in neckF])
# tuck the MakeHuman neck top slightly inward where Eleven's skin will cover it
for v in nverts:
    d = (v.co - (Vector((cM.x, cM.y, zcm)) + pn * GAP)).dot(pn)
    if d > -0.002:
        k = min(1.0, (d + 0.002) / 0.006)
        rad = Vector((v.co.x - cM.x, v.co.y - cM.y, 0))
        if rad.length > 1e-6: v.co -= rad.normalized() * 0.0016 * k
# merge the head
uvB = bb.loops.layers.uv.active or bb.loops.layers.uv.new('UVMap')
dlB = bb.verts.layers.deform.verify()
uvE = eb.loops.layers.uv.active
body.data.materials.clear()
body.data.materials.append(bpy.data.materials.new('skin_tmp'))
for f in bb.faces: f.material_index = 0
mat_skin_idx = 0
body.data.materials.append(bm_mat)
mat_head_idx = len(body.data.materials) - 1
bmesh.ops.recalc_face_normals(eb, faces=eb.faces[:])            # Tripo winding is inconsistent in places
# faces still pointing into the skull (dark specks in render): flip them if they disagree with their neighbours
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
# shrink-wrap Eleven's lower neck onto the MakeHuman neck (fully at her edge, fading out 1.4 cm up)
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
    # weights: MakeHuman neck weights at the bottom, fading into the Head bone
    t = max(0.0, min(1.0, (h - 0.004) / 0.03)); t = t * t * (3 - 2 * t)
    _, ki, _ = kdN.find(v.co); base = dict(nverts[ki][dlB])
    v[dlB].clear()
    for gi, w in base.items():
        if (1 - t) * w > 1e-3: v[dlB][gi] = (1 - t) * w
    v[dlB][gH.index] = v[dlB].get(gH.index, 0) + t
    s = sum(v[dlB].values()) or 1
    for gi in list(v[dlB].keys()): v[dlB][gi] = v[dlB][gi] / s
# colour pairs for the skin match: Eleven texel at her lower neck vs the MakeHuman texel right underneath
pair_head, pair_skin = [], []
for ev, v in vmap.items():
    h = (v.co - p0).dot(pn)
    if 0.002 < h < SW and ev.link_loops:
        _, ki, _ = kdN.find(v.co); mv = nverts[ki]
        ml = next((l for l in mv.link_loops if l.face.material_index == mat_skin_idx), None)
        if ml is None: continue
        pair_head.append(tuple(ev.link_loops[0][uvE].uv)); pair_skin.append(tuple(ml[uvB].uv))
log('colour pairs', len(pair_head))
log('faces skipped (duplicates)', skipped)
log('overlap join: wrapped', wrapped, 'head verts onto the neck; overlap', OVER)
for v in bb.verts: v.co = MWi @ v.co
bb.normal_update(); bb.to_mesh(body.data); bb.free(); eb.free()
body.data.update()
log('stitched body verts', len(body.data.vertices), 'faces', len(body.data.polygons))
# ---------------------------------------------------------------- 6) materials (plain PBR, exportable, colour-matched)
def load_img(p):
    im = bpy.data.images.load(p, check_existing=True); return im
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
elimg = next(n.image for n in el.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE' and n.image and 'olor' in n.image.name)
head_tex = head_img
skin_src = load_img(os.path.join(DATA, 'skins', 'young_caucasian_female', 'young_lightskinned_female_diffuse.png'))
tgt = px_avg(head_tex or elimg, pair_head or head_uvs); src = px_avg(skin_src, skin_uvs or pair_skin)
fac = [max(0.4, min(2.2, t / max(1e-4, s))) for t, s in zip(tgt, src)]
log('skin match target', [round(x, 3) for x in tgt], 'src', [round(x, 3) for x in src], 'factor', [round(x, 3) for x in fac])
def recolor(src_im, name, fn, size=None):
    im = src_im.copy(); im.name = name
    if size and max(im.size) > size: im.scale(size, size)
    P = list(im.pixels)
    for k in range(0, len(P), 4):
        r, g, b = fn(P[k], P[k + 1], P[k + 2]); P[k] = r; P[k + 1] = g; P[k + 2] = b
    im.pixels[:] = P
    im.filepath_raw = os.path.join(WORK, name + '.png'); im.file_format = 'PNG'; im.save()
    return im
cl = lambda x: max(0.0, min(1.0, x))
skin_im = recolor(skin_src, 'eleven_skin', lambda r, g, b: (cl(r * fac[0]), cl(g * fac[1]), cl(b * fac[2])), 2048)
def pbr(name, im, rough, spec=0.35):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']; tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = im
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough
    if 'Specular IOR Level' in bsdf.inputs: bsdf.inputs['Specular IOR Level'].default_value = spec
    return m
me.materials[mat_skin_idx] = pbr('eleven_skin', skin_im, 0.55, 0.4)
# local colour correction under the seam (vertex colours): MakeHuman neck -> exactly Eleven's neck tone, fading out down the neck
SKW, SKH = skin_im.size; SKP = np.array(skin_im.pixels[:], dtype=np.float32).reshape(SKH, SKW, 4) if 'np' in globals() else None
import numpy as np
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
    corr[i] = np.clip(e / np.maximum(s, 1e-3), 0.55, 1.6)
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
log('seam colour correction on', len(corr), 'verts; mean factor', [round(float(x), 3) for x in (sum(corr.values()) / max(1, len(corr)))])
# gown: Eleven's own hospital-gown print (white cotton with a small grey-blue pattern), cut from her texture as a
# fabric swatch and tiled over the MakeHuman tunic at the same physical print size; the tunic's own shading stays
import numpy as np
def tri_area(a, b, c): return ((b - a).cross(c - a)).length * 0.5
def uv_area(a, b, c): return abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) * 0.5
elHips, elSp2 = EJ('Hips'), EJ('Spine2')
EM = 1.52 / (elTop - elFeet)                       # metres per Eleven unit
eme = el.data; euv = eme.uv_layers.active.data; eme.calc_loop_triangles()
sw = []; A3 = AU = 0.0
for lt in eme.loop_triangles:
    c = ME @ ((eme.vertices[lt.vertices[0]].co + eme.vertices[lt.vertices[1]].co + eme.vertices[lt.vertices[2]].co) / 3)
    if elHips.z + 0.04 < c.z < elSp2.z and abs(c.x) < 0.05 and c.y < elN.y - 0.025:
        P3 = [ME @ eme.vertices[i].co for i in lt.vertices]; U = [tuple(euv[li].uv) for li in lt.loops]
        A3 += tri_area(*P3) * EM * EM; AU += uv_area(*U); sw += U
mpu_el = math.sqrt(A3 / max(AU, 1e-9))                      # metres per UV unit on her gown
Wt, Ht = elimg.size
E = np.array(elimg.pixels[:], dtype=np.float32).reshape(Ht, Wt, 4)
side_m = float(os.environ.get('SWATCH', 0.06))
side_uv = side_m / mpu_el; npx = max(16, int(side_uv * Wt))
best = None
for k in range(0, len(sw), 3):
    u, v = sw[k]; x0s, y0s = int(u * Wt) - npx // 2, int(v * Ht) - npx // 2
    if x0s < 0 or y0s < 0 or x0s + npx > Wt or y0s + npx > Ht: continue
    pt = E[y0s:y0s + npx, x0s:x0s + npx, :3]
    lum = pt.mean(2); good = ((lum > 0.55) & (pt[..., 2] >= pt[..., 0] - 0.05)).mean()
    if best is None or good > best[0]: best = (good, x0s, y0s)
    if good > 0.985: break
_, x0s, y0s = best
patch = E[y0s:y0s + npx, x0s:x0s + npx, :3].copy()
log('gown swatch quality', round(best[0], 3))
log('gown swatch', npx, 'px for', side_m, 'm; her gown', round(mpu_el, 3), 'm per uv')
# make it tile: mirror-repeat
tile = np.concatenate([np.concatenate([patch, patch[:, ::-1]], 1), np.concatenate([patch[::-1], patch[::-1, ::-1]], 1)], 0)
tile_m = 2 * side_m
gown_avg = patch.reshape(-1, 3).mean(0)
log('gown swatch colour', [round(float(x), 3) for x in gown_avg])
for c in clothes:
    for slot in c.material_slots:
        m = slot.material; im = next((n.image for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image), None) if m and m.use_nodes else None
        if 'unic' in c.name and im:
            cm = c.data; cm.calc_loop_triangles(); cuv = cm.uv_layers.active.data
            a3 = au = 0.0
            for lt in cm.loop_triangles:
                a3 += tri_area(*[c.matrix_world @ cm.vertices[i].co for i in lt.vertices]) * (1.52 / (mpTop - mpFeet)) ** 2
                au += uv_area(*[tuple(cuv[li].uv) for li in lt.loops])
            mpu_t = math.sqrt(a3 / max(au, 1e-9))
            R = 2048
            src = np.array(im.pixels[:], dtype=np.float32).reshape(im.size[1], im.size[0], 4)
            yy, xx = np.mgrid[0:R, 0:R]
            sy = (yy * src.shape[0] // R); sx = (xx * src.shape[1] // R)
            lum = (src[sy, sx, 0] * 0.3 + src[sy, sx, 1] * 0.59 + src[sy, sx, 2] * 0.11)
            lum = np.clip(lum / max(1e-3, float(np.percentile(lum, 70))), 0.82, 1.04)[..., None]
            rep = mpu_t / tile_m                                 # tiles per uv unit
            ty = ((yy / R * rep) % 1.0 * tile.shape[0]).astype(int); tx = ((xx / R * rep) % 1.0 * tile.shape[1]).astype(int)
            out = np.ones((R, R, 4), dtype=np.float32); out[..., :3] = np.clip(tile[ty, tx] * lum, 0, 1)
            gim = bpy.data.images.new('eleven_gown', R, R, alpha=False); gim.pixels[:] = out.ravel()
            gim.filepath_raw = os.path.join(WORK, 'eleven_gown.png'); gim.file_format = 'PNG'; gim.save()
            slot.material = pbr('eleven_gown', gim, 0.88, 0.2)
            log('tunic', round(mpu_t, 3), 'm per uv ->', round(rep, 2), 'tiles per uv')
        elif im:
            fn = lambda r, g, b: tuple(cl(0.86 * (0.4 + 0.6 * (0.3 * r + 0.59 * g + 0.11 * b) / 0.5)) for _ in range(3))
            slot.material = pbr('eleven_slippers', recolor(im, 'eleven_slippers', fn, 512), 0.8, 0.2)# head texture: crop Eleven's 4096 atlas to the head islands so the face keeps its resolution
hu = [tuple(uvl[li].uv) for p in me.polygons if p.material_index == mat_head_idx for li in p.loop_indices]
u0 = max(0, min(u for u, v in hu) - 0.004); u1 = min(1, max(u for u, v in hu) + 0.004)
v0 = max(0, min(v for u, v in hu) - 0.004); v1 = min(1, max(v for u, v in hu) + 0.004)
log('head uv bbox', round(u0, 3), round(u1, 3), round(v0, 3), round(v1, 3))
W_, H_ = elimg.size
x0, x1, y0, y1 = int(u0 * W_), int(math.ceil(u1 * W_)), int(v0 * H_), int(math.ceil(v1 * H_))
cw, ch = x1 - x0, y1 - y0
if False:
    P = elimg.pixels[:]
    crop = bpy.data.images.new('eleven_head', cw, ch, alpha=False)
    out = [0.0] * (cw * ch * 4)
    for yy in range(ch):
        a = ((y0 + yy) * W_ + x0) * 4; out[yy * cw * 4:(yy + 1) * cw * 4] = P[a:a + cw * 4]
    crop.pixels[:] = out
    side = 2048
    if max(cw, ch) > side: crop.scale(min(side, cw), min(side, ch))
    crop.filepath_raw = os.path.join(WORK, 'eleven_head.png'); crop.file_format = 'PNG'; crop.save()
    for p in me.polygons:
        if p.material_index != mat_head_idx: continue
        for li in p.loop_indices:
            u, v = uvl[li].uv; uvl[li].uv = ((u - u0) / (u1 - u0), (v - v0) / (v1 - v0))
    me.materials[mat_head_idx] = pbr('eleven_head', crop, 0.6, 0.35)
    log('head texture cropped', cw, ch)
else:
    me.materials[mat_head_idx] = pbr('eleven_head', head_img or elimg, 0.6, 0.35)

# ---------------------------------------------------------------- 7) join clothes into the body, clean, export
bpy.data.objects.remove(el); bpy.data.objects.remove(elArm)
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
# limit to 4 influences, normalise (game skinning)
bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
bpy.ops.object.vertex_group_limit_total(group_select_mode='BONE_DEFORM', limit=4)
bpy.ops.object.vertex_group_normalize_all(group_select_mode='BONE_DEFORM', lock_active=False)
bpy.ops.object.mode_set(mode='OBJECT')
for vg in list(body.vertex_groups):
    if not rig.data.bones.get(vg.name): body.vertex_groups.remove(vg)
log('final mesh verts', len(body.data.vertices), 'faces', len(body.data.polygons), 'materials', [m.name for m in body.data.materials])
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(WORK, 'eleven_build.blend'))
for x in bpy.context.selected_objects: x.select_set(False)
rig.select_set(True); body.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', use_selection=True, export_skins=True, export_animations=False,
                          export_morph=False, export_image_format='JPEG', export_jpeg_quality=90, export_yup=True, export_apply=False,
                          export_vertex_color='ACTIVE', export_active_vertex_color_when_no_material=True)
log('done', OUT, round(os.path.getsize(OUT) / 1048576, 2), 'MB')
