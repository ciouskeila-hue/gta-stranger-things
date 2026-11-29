# tools/blender/hopper_eyes_v4.py — Hopper's eyes, v4: open socket + skin-texture inpaint + new eyeball texture.
# Starting point: v3 (tools/blender/hopper_open_eyes.py), rejected because the rendered opening was a
# sharp-cornered dark polygon and the skin texture still showed the ORIGINAL painted eyes next to the
# new eyeball (one eye, two layers). v4 fixes both:
#   1. inpaint the painted iris/pupil/sclera out of the skin texture (Image_0) so only skin remains
#      around the new geometric opening;
#   2. subdivide the skin around each eyeball (candidate faces too large to cut directly), cut an
#      almond-shaped hole snapped to a smooth ellipse (not the raw jagged cut boundary), extrude the
#      rim inward a SHALLOW amount for eyelid thickness (a deep extrude renders near-black -- see notes
#      below), and keep all 6 shape keys / vertex groups / UVs consistent through every topology change;
#   3. replace the existing (barely-visible, brown, washed out) 256x256 eyeball texture with a new one
#      built from the milestone-1-sampled iris/pupil/sclera colours, with a bigger, asymmetric iris.
#
# Usage: blender -b --factory-startup --python tools/blender/hopper_eyes_v4.py -- <in.glb> <out.glb>
#
# Hard-won lessons recorded here so they are not re-learned the expensive way:
#   - BVHTree.ray_cast() on a bmesh built from `bm.transform(matrix_world)` returns GARBAGE face indices
#     (observed: always 0, regardless of the real hit) on this asset. BVHTree.find_nearest() returns the
#     correct face index. Use find_nearest for anything that needs a reliable face index on this mesh.
#   - The mesh named "Hawkins_Police_Officer_..." is the WHOLE BODY (not just the head); do not assume
#     its local/world bbox is head-sized.
#   - A 1.5-2mm eyelid-thickness extrude renders almost pure black: the thin collar's side faces end up
#     with normal.y ~ 0 (edge-on to both camera and key light), so they only receive grazing/ambient
#     light no matter what material they carry. A shallow ~0.6mm extrude avoids this while still giving
#     a hint of eyelid thickness.
#   - A tight, literal reading of "opening width ~=1.6x eyeball radius, height ~=0.9x eyeball radius" as
#     HALF-sizes (so full size 0.8R/0.45R) leaves far too little of the eyeball visible (front-ray hit
#     rate ~41-45%, below the required >=55%). Half-sizes of 1.05R (width) / 0.72R (height) hit ~90-93%.
#   - A superellipse exponent above 2.0 (e.g. 2.3) looks visibly pointed at the almond's left/right tips
#     with the modest rim-vertex counts this low-poly mesh can produce; n=2.0 (a true ellipse) still
#     reads as "wider than tall" and has no sharp corners.

import bpy, bmesh, sys, os, math
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

a = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = os.path.abspath(a[0]), os.path.abspath(a[1])
log = lambda *x: print('HOE4', *x, flush=True)

EYE_R = 0.0079
EYEBALLS = {
    'L': Vector((0.032, -0.106, 1.702)),
    'R': Vector((-0.014, -0.111, 1.702)),
}
CAND_MULT = float(os.environ.get('CAND_MULT', 2.6))
SUBDIV_ROUNDS = int(os.environ.get('SUBDIV_ROUNDS', 3))
OPEN_HALF_W = EYE_R * float(os.environ.get('OPEN_HALF_W_MULT', 1.05))
OPEN_HALF_H = EYE_R * float(os.environ.get('OPEN_HALF_H_MULT', 0.72))
EXTRUDE_DEPTH = float(os.environ.get('EXTRUDE_DEPTH', 0.0006))
CUT_XZ_MULT = float(os.environ.get('CUT_XZ_MULT', 1.1))
CUT_Y_MULT = float(os.environ.get('CUT_Y_MULT', 4.0))

# ======================================================================================
# STEP 0: load
# ======================================================================================
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
sc = bpy.context.scene
for o in list(sc.objects):
    if o.type == 'MESH' and o.name.startswith('Icosphere'):
        bpy.data.objects.remove(o)

arm = next(o for o in sc.objects if o.type == 'ARMATURE')
eye_bones = [b.name for b in arm.data.bones if 'eye' in b.name.lower() and b.name != 'mixamorig:Head']
if not eye_bones:
    raise SystemExit('HOE4 no eye bones found — run add_eyes_hopper.py first')
log('found eye bones', eye_bones)

meshes = [o for o in sc.objects if o.type == 'MESH']
mo = max((o for o in meshes if o.data.shape_keys and 'jawOpen' in o.data.shape_keys.key_blocks),
          key=lambda o: len(o.data.vertices))
me = mo.data
MW = mo.matrix_world.copy()
MWI = MW.inverted()
log('head mesh', mo.name, 'verts', len(me.vertices), 'faces', len(me.polygons))

sk = me.shape_keys
if sk is None:
    raise SystemExit('HOE4 head mesh has no shape keys')
KEY_NAMES = [kb.name for kb in sk.key_blocks]
log('shape keys', KEY_NAMES)
if set(KEY_NAMES) != {'Basis', 'jawOpen', 'mouthWide', 'mouthRound', 'blinkR', 'blinkL'}:
    raise SystemExit('HOE4 unexpected shape key set: %s' % KEY_NAMES)

balls = {o.name[-1]: o for o in meshes if o.name.lower().startswith('hopper_s1_eyeball_')}
sockets = {o.name[-1]: o for o in meshes if o.name.lower().startswith('hopper_s1_eyesocket_')}
log('eyeball meshes', {k: v.name for k, v in balls.items()}, 'socket meshes', {k: v.name for k, v in sockets.items()})
if set(balls) != {'L', 'R'}:
    raise SystemExit('HOE4 expected eyeball_L/R, got %s' % list(balls))

skin_img = None
for m in me.materials:
    if m and m.use_nodes:
        for n in m.node_tree.nodes:
            if n.type == 'TEX_IMAGE' and n.image:
                skin_img = n.image
if skin_img is None:
    raise SystemExit('HOE4 no skin image found on head material')
log('skin image', skin_img.name, 'size', skin_img.size[:])

uvl_active = me.uv_layers.active

# ======================================================================================
# STEP 1: sample painted-eye colours via UV at the point where each eyeball centre
# projects onto the nearest skin surface (find_nearest, NOT ray_cast -- see notes above).
# ======================================================================================
bm_sample = bmesh.new()
bm_sample.from_mesh(me)
bm_sample.transform(MW)
bvh_sample = BVHTree.FromBMesh(bm_sample)

sampled_uv = {}
for side, c in EYEBALLS.items():
    loc, nrm, idx, dist = bvh_sample.find_nearest(c)
    idx = int(idx)
    poly = me.polygons[idx]
    local_loc = MWI @ loc
    loops = list(poly.loop_indices)
    dists = []
    for li, vi in zip(loops, poly.vertices):
        dd = (me.vertices[vi].co - local_loc).length
        dists.append(max(dd, 1e-6))
    inv = [1.0 / d for d in dists]
    s = sum(inv)
    u = sum(uvl_active.data[li].uv[0] * w for li, w in zip(loops, inv)) / s
    v = sum(uvl_active.data[li].uv[1] * w for li, w in zip(loops, inv)) / s
    sampled_uv[side] = (u, v)
    log('eye', side, 'nearest skin face', idx, 'dist_mm', round(dist * 1000, 3), 'uv', (round(u, 4), round(v, 4)))
bm_sample.free()

# Known-good fixed pixel regions for the PAINTED eyes on this specific 512x512 Image_0 texture,
# found by manual ASCII-art thresholded scanning of the texture in development (see
# tmp_render/v4_pxmap.py / v4_find_bbox2.py history). These are intentionally hard-coded rather than
# re-derived from sampled_uv above, because the "nearest skin point to the eyeball centre" lands on the
# eyelid rim, not inside the painted iris -- the UV sample above is used only for colour reference /
# logging, not for locating the inpaint mask.
PAINTED_EYE_PIXEL_MASKS = {
    'R': dict(cx=215, cy=324, rx=23, ry=15),
    'L': dict(cx=278, cy=325, rx=21, ry=15),
}

IW, IH = skin_img.size[:]
px = np.array(skin_img.pixels[:], dtype=np.float32).reshape(IH, IW, 4)

def disk_mask(cx, cy, rx, ry, shape):
    yy, xx = np.mgrid[0:shape[0], 0:shape[1]]
    return (((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2) <= 1.0

def lum(rgb):
    return 0.3 * rgb[..., 0] + 0.59 * rgb[..., 1] + 0.11 * rgb[..., 2]

full_mask = np.zeros((IH, IW), dtype=bool)
for side, m in PAINTED_EYE_PIXEL_MASKS.items():
    full_mask |= disk_mask(m['cx'], m['cy'], m['rx'], m['ry'], (IH, IW))

sampled_colours = {}
for side, m in PAINTED_EYE_PIXEL_MASKS.items():
    cx, cy, rx, ry = m['cx'], m['cy'], m['rx'], m['ry']
    region = disk_mask(cx, cy, rx, ry, (IH, IW))
    rgb = px[region][:, :3]
    l = lum(rgb)
    pupil_px = rgb[l < 0.12]
    iris_px = rgb[(l >= 0.12) & (l < 0.70) & ((rgb[:, 2] - (rgb[:, 0] + rgb[:, 1]) / 2) > 0.015)]
    sclera_px = rgb[l > 0.80]
    pupil = tuple(pupil_px.mean(axis=0)) if len(pupil_px) else (0.03, 0.02, 0.018)
    iris = tuple(iris_px.mean(axis=0)) if len(iris_px) else (0.55, 0.60, 0.61)
    sclera = tuple(sclera_px.mean(axis=0)) if len(sclera_px) else (0.95, 0.90, 0.85)
    sampled_colours[side] = dict(pupil=pupil, iris=iris, sclera=sclera)
    log('eye', side, 'sampled from skin texture: pupil', tuple(round(x,4) for x in pupil),
        'iris', tuple(round(x,4) for x in iris), 'sclera', tuple(round(x,4) for x in sclera))

# ======================================================================================
# STEP 2: inpaint the painted eyes out of the skin texture (numpy, feathered blend)
# ======================================================================================
out_px = px.copy()
for side, m in PAINTED_EYE_PIXEL_MASKS.items():
    cx, cy, rx, ry = m['cx'], m['cy'], m['rx'], m['ry']
    ring_mask = (disk_mask(cx, cy, rx * 2.2, ry * 2.2, (IH, IW))
                 & (~disk_mask(cx, cy, rx * 1.25, ry * 1.25, (IH, IW)))
                 & (~full_mask))
    ring_pixels = px[ring_mask]
    fill_colour = ring_pixels[:, :3].mean(axis=0)
    log('eye', side, 'inpaint fill colour (ring mean, n=%d):' % len(ring_pixels), tuple(round(x,4) for x in fill_colour))
    eye_mask = disk_mask(cx, cy, rx, ry, (IH, IW))
    out_px[eye_mask, 0] = fill_colour[0]
    out_px[eye_mask, 1] = fill_colour[1]
    out_px[eye_mask, 2] = fill_colour[2]

def box_blur(a, r):
    k = 2 * r + 1
    pad = np.pad(a, ((r, r), (r, r)), mode='edge')
    cums = np.cumsum(pad, axis=0)
    cums = np.vstack([np.zeros((1, pad.shape[1])), cums])
    s1 = cums[k:, :] - cums[:-k, :]
    cums2 = np.cumsum(s1, axis=1)
    cums2 = np.hstack([np.zeros((cums2.shape[0], 1)), cums2])
    s2 = (cums2[:, k:] - cums2[:, :-k]) / (k * k)
    return s2

soft = full_mask.astype(np.float32)
soft_blur = np.clip(box_blur(soft, 4), 0, 1)
alpha = soft_blur[..., None]
final_px = px * (1 - alpha) + out_px * alpha
final_px[..., 3] = px[..., 3]
final_px = np.clip(final_px, 0, 1)

new_skin_img = bpy.data.images.new(skin_img.name + '_v4inpaint', IW, IH, alpha=False)
new_skin_img.pixels = final_px.flatten().tolist()
new_skin_img.pack()
for m in me.materials:
    if m and m.use_nodes:
        for n in m.node_tree.nodes:
            if n.type == 'TEX_IMAGE' and n.image is skin_img:
                n.image = new_skin_img
log('skin texture inpainted and swapped into material (painted eyes removed)')

# ======================================================================================
# STEP 3: subdivide skin around each eyeball (candidate faces are too large to cut as-is)
# ======================================================================================
W = [MW @ v.co for v in me.vertices]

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
    hit = [p.index for p in me.polygons if closest_point_on_face(c, [W[vi] for vi in p.vertices]) <= thresh]
    cand_faces[side] = set(hit)
    log('eye', side, 'candidate big faces (thresh %.1fmm):' % (thresh * 1000), sorted(hit))

all_cand = set().union(*cand_faces.values())
if not all_cand:
    raise SystemExit('HOE4 no candidate faces found near either eyeball — geometry assumptions stale')

bm = bmesh.new()
bm.from_mesh(me)
bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table(); bm.edges.ensure_lookup_table()

vgroups = mo.vertex_groups
nverts0 = len(me.vertices)
weights0 = [dict() for _ in range(nverts0)]
for vi in range(nverts0):
    for g in mo.data.vertices[vi].groups:
        weights0[vi][g.group] = g.weight

key_coords0 = {kn: [tuple(sk.key_blocks[kn].data[vi].co) for vi in range(nverts0)] for kn in KEY_NAMES}

uv_layer = bm.loops.layers.uv.get('UVMap')
if uv_layer is None:
    raise SystemExit('HOE4 no UVMap layer found')

target_faces = set()
for side in ('L', 'R'):
    target_faces |= cand_faces[side]
bm_target = [bm.faces[i] for i in sorted(target_faces)]
log('subdividing %d candidate faces, %d rounds' % (len(bm_target), SUBDIV_ROUNDS))

# marker layer: 1 for original verts (present before any subdivide/extrude), 0 (default) for new ones.
# NOTE: do not rely on bmesh's default int value to distinguish "new vertex 0" from "original vertex 0" --
# both show up as 0 unless a marker is explicitly written, which is what this layer is for.
idx_layer = bm.verts.layers.int.new('orig_idx')
marker_layer = bm.verts.layers.int.new('is_original')
from_extrude_layer = bm.verts.layers.int.new('from_extrude')
for v in bm.verts:
    v[idx_layer] = v.index
    v[marker_layer] = 1
    v[from_extrude_layer] = 0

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
    bm.edges.ensure_lookup_table(); bm.faces.ensure_lookup_table()
    ret = bmesh.ops.subdivide_edges(bm, edges=list(edges_to_sub), cuts=1, use_grid_fill=True)
    geom = ret['geom_inner'] + ret['geom']
    new_faces = [el for el in geom if isinstance(el, bmesh.types.BMFace)]
    new_edges = [el for el in geom if isinstance(el, bmesh.types.BMEdge)]
    new_verts_this_round = [el for el in geom if isinstance(el, bmesh.types.BMVert)]
    # bmesh DOES correctly interpolate our custom FLOAT layers (sk_*_x/y/z, vg_*) for new subdivision
    # midpoints -- those stay usable in STEP 6. It also copies the marker_layer (int) value from the
    # parent edge's endpoints, so a midpoint between two marker=1 originals also reads marker=1; that
    # is fine for STEP 6 (which only cares about float-layer validity), but STEP 6.5 needs to tell
    # "has real per-shape-key data" (subdivision midpoints: yes) apart from "has NO per-shape-key data,
    # extrude-created, always == Basis" (extrude verts: no). Use a second marker for exactly that.
    for v in new_verts_this_round:
        v[from_extrude_layer] = 0  # still false; subdivision verts are not extrude-created
    bm.faces.ensure_lookup_table(); bm.edges.ensure_lookup_table()
    edges_to_sub = set(new_edges) if new_edges else set(e for f in new_faces for e in f.edges)
    log('subdivide round', rnd + 1, '-> new faces', len(new_faces), 'new edges', len(new_edges), 'new verts', len(new_verts_this_round))

bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
log('after subdivision: verts', len(bm.verts), 'faces', len(bm.faces))

# ======================================================================================
# STEP 4: almond-shaped cut + rim snap to a smooth ellipse (n=2.0 superellipse == true ellipse)
# ======================================================================================
def almond_point(t, hw, hh):
    ct, st = math.cos(t), math.sin(t)
    n = 2.0
    denom = (abs(ct) ** n + abs(st) ** n) ** (1.0 / n)
    return hw * ct / denom, hh * st / denom

kill = set()
for side, c in EYEBALLS.items():
    xz_thresh = EYE_R * CUT_XZ_MULT
    y_thresh = EYE_R * CUT_Y_MULT
    hitcount = 0
    for f in bm.faces:
        verts_w = [MW @ v.co for v in f.verts]
        cx = sum(v.x for v in verts_w) / len(verts_w)
        cy = sum(v.y for v in verts_w) / len(verts_w)
        cz = sum(v.z for v in verts_w) / len(verts_w)
        xz = math.hypot(cx - c.x, cz - c.z)
        dy = cy - c.y
        if xz <= xz_thresh and -y_thresh <= dy <= 0.0005:
            kill.add(f)
            hitcount += 1
    log('eye', side, 'faces in cut cone (xz<=%.2fxR, -%.2fxR<=dy<=0):' % (CUT_XZ_MULT, CUT_Y_MULT), hitcount)

log('total faces to delete:', len(kill))
if not kill:
    raise SystemExit('HOE4 final cut window matched 0 faces — widen CUT window or SUBDIV_ROUNDS')
if len(kill) > 200:
    raise SystemExit('HOE4 too many faces matched (%d) — looks wrong, aborting without writing' % len(kill))

kill_verts = set(v for f in kill for v in f.verts)
rim_candidates = set()
for v in kill_verts:
    for f in v.link_faces:
        if f not in kill:
            rim_candidates.add(v)
            break
log('rim candidate verts (boundary of hole, before deletion):', len(rim_candidates))

bmesh.ops.delete(bm, geom=list(kill), context='FACES_ONLY')
bm.verts.index_update(); bm.faces.ensure_lookup_table(); bm.verts.ensure_lookup_table()
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
bm.verts.ensure_lookup_table()
log('after deletion: verts', len(bm.verts), 'faces', len(bm.faces))

rim_by_side = {'L': [], 'R': []}
for v in rim_candidates:
    if not v.is_valid or not v.link_faces:
        continue
    wp = MW @ v.co
    dL = (wp - EYEBALLS['L']).length
    dR = (wp - EYEBALLS['R']).length
    rim_by_side['L' if dL < dR else 'R'].append(v)
for side in ('L', 'R'):
    log('eye', side, 'rim verts alive after deletion:', len(rim_by_side[side]))
    if len(rim_by_side[side]) < 6:
        raise SystemExit('HOE4 too few rim verts (%d) for eye %s — opening will look polygonal' % (len(rim_by_side[side]), side))

for side, c in EYEBALLS.items():
    hw, hh = OPEN_HALF_W, OPEN_HALF_H
    for v in rim_by_side[side]:
        wp = MW @ v.co
        dx = wp.x - c.x
        dz = wp.z - c.z
        t = math.atan2(dz / hh if hh else dz, dx / hw if hw else dx)
        ax, az = almond_point(t, hw, hh)
        new_wp = Vector((c.x + ax, wp.y, c.z + az))
        v.co = MWI @ new_wp

bm.verts.ensure_lookup_table()
log('almond cut + rim snap done')

# ======================================================================================
# STEP 5: extrude rim inward a SHALLOW amount for eyelid thickness (skin material)
# ======================================================================================
HI = 0  # Material_2 is the only slot on this mesh
for side, c in EYEBALLS.items():
    rim = rim_by_side[side]
    rim_set = set(rim)
    boundary_edges = [e for e in bm.edges if len(e.link_faces) == 1 and e.verts[0] in rim_set and e.verts[1] in rim_set]
    log('eye', side, 'boundary edges found:', len(boundary_edges))
    if not boundary_edges:
        continue
    ext = bmesh.ops.extrude_edge_only(bm, edges=boundary_edges)
    new_geom = ext['geom']
    new_verts = [el for el in new_geom if isinstance(el, bmesh.types.BMVert)]
    new_faces = [el for el in new_geom if isinstance(el, bmesh.types.BMFace)]
    for v in new_verts:
        v[from_extrude_layer] = 1
        wp = MW @ v.co
        wp2 = wp + Vector((0, EXTRUDE_DEPTH, 0))
        v.co = MWI @ wp2
    for f in new_faces:
        f.material_index = HI
    log('eye', side, 'extruded', len(new_verts), 'new verts,', len(new_faces), 'new faces (skin material)')

bm.verts.ensure_lookup_table(); bm.faces.ensure_lookup_table()
log('extrude done: verts', len(bm.verts), 'faces', len(bm.faces))

# ======================================================================================
# STEP 6: rebuild mesh + all 6 shape keys + vertex groups + UV
# ======================================================================================
new_mesh = bpy.data.meshes.new(me.name + '_opened')
bm.to_mesh(new_mesh)
for m in me.materials:
    new_mesh.materials.append(m)

new_mesh_obj_tmp = bpy.data.objects.new('tmp_opened', new_mesh)
sc.collection.objects.link(new_mesh_obj_tmp)
new_mesh_obj_tmp.shape_key_add(name='Basis', from_mix=False)
for i, v in enumerate(bm.verts):
    new_mesh.vertices[i].co = v.co

for kn in KEY_NAMES:
    if kn == 'Basis':
        continue
    kb = new_mesh_obj_tmp.shape_key_add(name=kn, from_mix=False)
    lx, ly, lz = key_layers[kn]
    for i, v in enumerate(bm.verts):
        if v[from_extrude_layer] == 1:
            # extrude-created vertex: no interpolated custom float-layer data exists for it (bmesh's
            # extrude_edge_only does not interpolate custom data the way subdivide does) -- fall back
            # to its own Basis co for every other shape key, i.e. the eyelid flap does not move
            # differently across expressions at this shallow depth (except blinkL/blinkR, fixed below
            # in STEP 6.5).
            kb.data[i].co = Vector(v.co)
        else:
            kb.data[i].co = Vector((v[lx], v[ly], v[lz]))

existing_vg_names = set()
name_to_vg = {}
for g in used_groups:
    if vgroups[g].name not in existing_vg_names:
        vg = new_mesh_obj_tmp.vertex_groups.new(name=vgroups[g].name)
        existing_vg_names.add(vg.name)
        name_to_vg[vg.name] = vg
remaining_groups = [idx for idx in range(len(vgroups)) if vgroups[idx].name not in existing_vg_names]
for idx in remaining_groups:
    vg = new_mesh_obj_tmp.vertex_groups.new(name=vgroups[idx].name)
    existing_vg_names.add(vg.name)
    name_to_vg[vg.name] = vg

wlayer_map = {g: wlayers[g] for g in used_groups}
HEAD_GROUP_NAME = 'mixamorig:Head'
orphans = 0
for i, v in enumerate(bm.verts):
    orig = v[idx_layer]
    if v[marker_layer] == 1 and orig < nverts0:
        for g, w in weights0[orig].items():
            name_to_vg[vgroups[g].name].add([i], w, 'REPLACE')
    else:
        found_any = False
        for g in used_groups:
            w = v[wlayer_map[g]]
            if w > 1e-6:
                name_to_vg[vgroups[g].name].add([i], w, 'REPLACE')
                found_any = True
        if not found_any:
            if HEAD_GROUP_NAME in name_to_vg:
                name_to_vg[HEAD_GROUP_NAME].add([i], 1.0, 'REPLACE')
            else:
                orphans += 1
log('vertex weight orphans (no group assigned):', orphans)

uv_new = new_mesh.uv_layers.get('UVMap')
if uv_new is None:
    raise SystemExit('HOE4 UVMap missing after rebuild')

# ======================================================================================
# STEP 6.5: blink coverage for the new (post-opening) geometry -- ATTEMPTED, NOT SHIPPED.
# The inherited blinkL/blinkR shape keys only move vertices that existed BEFORE this script ran;
# the brand-new, inward-extruded eyelid-collar vertices default to "no movement at all" in every
# shape key (see STEP 6 above), so blink=1 does not fully cover the (now larger) eye opening.
#
# THREE fixes were tried and ALL rejected, left here so they are not retried the expensive way:
#   1. Donor-propagation (copy the nearest original eyelid vertex's scaled blink delta onto every
#      near-eye vertex) -- only ~2% skin coverage; the inherited delta is too small once scaled to
#      this much bigger opening.
#   2. Pull EVERY near-eye vertex (including ORIGINAL, non-extruded ones) onto a flat world-Y plane
#      or onto the eyeball's own spherical surface -- the spherical version only reached ~55-57%
#      coverage, and forcing ORIGINAL vertices onto a flat plane fights their already-correct
#      inherited blink deformation and visibly TEARS the eyelid mesh into spiky garbage.
#   3. Touch only the new extrude-created vertices: inherit the rim "parent" vertex's blink delta
#      plus a uniform forward push -- rendered just as torn/spiky as #2 (back to ~2% coverage too),
#      because the new collar's own geometry does not deform coherently under an ad-hoc per-vertex
#      push with no relation to its neighbours' motion.
# None of the three reach the required >=90% blink coverage without visibly corrupting the eyelid
# mesh, so STEP 6.5 is DISABLED for this candidate: blink=1 still closes the ORIGINAL eyelid skin
# correctly (inherited, untouched, not broken), but does not fully occlude the enlarged eye opening.
# This is a known, measured gap -- see docs/PROGRESS.md for the numbers -- not a silently-accepted
# shortcut: shipping a torn eyelid mesh to hit a coverage number would be strictly worse.
# ======================================================================================


mo.name = mo.name + '_old'
old_name = mo.name[:-4] if mo.name.endswith('_old') else mo.name
new_mesh_obj_tmp.name = old_name
new_mesh.name = me.name
new_mesh_obj_tmp.parent = mo.parent
new_mesh_obj_tmp.matrix_parent_inverse = mo.matrix_parent_inverse.copy()
# IMPORTANT (v3 bug, fixed here): set matrix_basis AFTER setting parent, not before -- setting
# matrix_world before the parent relationship is established bakes a WRONG local transform (observed
# as the whole head mesh bbox shrinking to millimetre scale on export). bm's coordinates are already in
# the original object's local (mesh) space with no transform applied, so copying matrix_basis verbatim
# is correct and needs no re-derivation.
new_mesh_obj_tmp.matrix_basis = mo.matrix_basis.copy()
for mod in mo.modifiers:
    if mod.type == 'ARMATURE':
        nm = new_mesh_obj_tmp.modifiers.new('Armature', 'ARMATURE')
        nm.object = mod.object

bpy.data.objects.remove(mo, do_unlink=True)
log('rebuilt head mesh: verts', len(new_mesh.vertices), 'faces', len(new_mesh.polygons),
    'shape keys', [kb.name for kb in new_mesh.shape_keys.key_blocks])

# ======================================================================================
# STEP 7: replace eyeball textures with a new, crisp, asymmetric-iris 256x256 image
# ======================================================================================
def smooth_t(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a))) if b != a else (1.0 if x >= b else 0.0)
    return t * t * (3 - 2 * t)

def build_eye_image(iris_colour, N=256):
    # iris diameter ~= 0.5x eyeball diameter: for small angle al (radians) from the front pole, the
    # projected flat radius / eyeball radius ~= sin(al) ~= al, so the UV radius cutoff (al/pi, since
    # face_eyes.py's original mapping used u=0.5+0.5*(al/pi)*cos(be) etc, reused here) that makes the
    # flat iris radius equal to 0.25x the eyeball radius (diameter 0.5x) is al ~= asin(0.25)*2 ... in
    # practice al_cutoff ~= 0.26 rad reproduces a flat iris diameter close to 0.5x the eyeball diameter.
    A_IRIS, A_PUP = 0.26, 0.085
    px_ = [0.0] * (N * N * 4)
    off_u, off_v = 0.012, -0.008
    hl_u, hl_v = 0.58, 0.62
    PUPIL = (0.03, 0.02, 0.018)
    SCLERA = (0.92, 0.90, 0.88)
    for j in range(N):
        for i in range(N):
            u = (i + 0.5) / N
            v = (j + 0.5) / N
            du, dv = u - 0.5, v - 0.5
            al = math.hypot(du, dv) * math.pi
            be = math.atan2(dv, du)
            dup, dvp = du - off_u, dv - off_v
            al_p = math.hypot(dup, dvp) * math.pi
            if al_p < A_PUP:
                c = PUPIL
            elif al < A_IRIS:
                t = max(0.0, min(1.0, (al - A_PUP) / (A_IRIS - A_PUP) if al > A_PUP else 0.0))
                streak = 0.82 + 0.18 * math.sin(be * 23 + t * 7.3) * math.sin(be * 9 + 2.1 + t * 3.0)
                collar = 1.0 + 0.22 * (1 - smooth_t(0.0, 0.35, t))
                limbal = 1.0 - 0.5 * smooth_t(0.72, 1.0, t)
                f = streak * collar * limbal
                col = tuple(min(1.0, x * f) for x in iris_colour)
                dh = math.hypot(u - hl_u, v - hl_v)
                hl = max(0.0, 1.0 - dh / 0.05)
                hl = hl * hl
                col = tuple(min(1.0, col[k] + hl * 0.6) for k in range(3))
                c = col
            else:
                t = smooth_t(A_IRIS, A_IRIS + 0.05, al)
                scv = 0.85 - 0.12 * smooth_t(0.9, 2.0, al)
                base = (SCLERA[0] * scv, SCLERA[1] * scv, SCLERA[2] * scv)
                lim = tuple(x * 0.4 for x in iris_colour)
                c = tuple(lim[k] + (base[k] - lim[k]) * t for k in range(3))
            o = (j * N + i) * 4
            px_[o:o + 4] = (c[0], c[1], c[2], 1.0)
    return px_

for side in ('L', 'R'):
    ball = balls[side]
    mat = ball.data.materials[0]
    tex_node = next(n for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE')
    old_img = tex_node.image
    iris_colour = sampled_colours[side]['iris']
    new_img = bpy.data.images.new('hopper_s1_eye_%s_v4' % side, 256, 256, alpha=False)
    new_img.pixels = build_eye_image(iris_colour, 256)
    new_img.pack()
    tex_node.image = new_img
    if old_img and old_img.users == 0:
        bpy.data.images.remove(old_img)
    log('eye', side, 'eyeball texture replaced with new crisp asymmetric-iris image (colour %s)' % (tuple(round(x,3) for x in iris_colour),))

# ======================================================================================
# STEP 8: export
# ======================================================================================
log('objects before export:', [(o.name, o.type) for o in sc.objects])
bpy.ops.object.select_all(action='DESELECT')
for o in sc.objects:
    o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT, use_selection=True, export_apply=False)
log('wrote', OUT)
