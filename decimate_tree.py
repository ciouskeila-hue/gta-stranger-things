"""Turn a photogrammetry fir into a browser-sized tree.

The Poly Haven source is ~4.2M triangles for a single 19 m tree — a single
instance would blow the whole level's budget. This script:

  1. keeps only the first tree (the source file packs A/B/C variants),
  2. decimates each material region to its own budget (bark and twigs need
     different triangle densities to still read as a tree),
  3. normalises the trunk to the origin, standing on y = 0,
  4. exports a GLB with the alpha-tested twig material preserved.

Run:  blender -b --python decimate_tree.py -- <in.gltf> <out.glb> [targetTris]
"""
import bpy, bmesh, sys, os, json

argv = sys.argv[sys.argv.index('--') + 1:]
src, dst = argv[0], argv[1]
target = int(argv[2]) if len(argv) > 2 else 35000

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)

# --- keep the first tree only ------------------------------------------------
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
meshes.sort(key=lambda o: o.name)
keep = meshes[0]
for o in meshes[1:]:
    bpy.data.objects.remove(o, do_unlink=True)

# --- decimate per material slot ---------------------------------------------
# Splitting by material lets the twig cards keep their silhouette while the
# trunk, which is mostly hidden by foliage, drops much harder.
me = keep.data
total = len(me.polygons)
report = {'src_tris': total, 'target': target, 'regions': []}

# vertex-group-free approach: use bmesh to partition by material index
bm = bmesh.new()
bm.from_mesh(me)
bm.faces.ensure_lookup_table()

by_mat = {}
for f in bm.faces:
    by_mat.setdefault(f.material_index, []).append(f)

# The twig cards ARE the tree — they hold every needle. The trunk is a thin
# cylinder the fog hides, so it can lose almost everything. Budget by role,
# not by the source's face count (the twigs are 97% of the source, and a
# proportional split hands them everything and still leaves them sparse).
for mi, faces in by_mat.items():
    name = me.materials[mi].name if mi < len(me.materials) else f'mat{mi}'
    if 'twig' in name.lower():
        budget = int(target * 0.86)
    elif 'bark' in name.lower() or 'trunk' in name.lower():
        budget = int(target * 0.06)
    else:
        budget = int(target * 0.08)
    budget = max(400, min(budget, len(faces)))
    report['regions'].append({
        'material': name, 'faces': len(faces), 'budget': budget,
    })
bm.free()

# Blender's decimate modifier is applied to whole objects, so split each
# material region into its own object, decimate, then join back.
per_mat = []
for mi in by_mat:
    dup = keep.copy()
    dup.data = keep.data.copy()
    bpy.context.collection.objects.link(dup)
    # keep only the faces of this material
    b2 = bmesh.new()
    b2.from_mesh(dup.data)
    b2.faces.ensure_lookup_table()
    kill = [f for f in b2.faces if f.material_index != mi]
    bmesh.ops.delete(b2, geom=kill, context='FACES')
    b2.to_mesh(dup.data)
    b2.free()
    per_mat.append((dup, mi))

bpy.data.objects.remove(keep, do_unlink=True)

# decimate each part
for dup, mi in per_mat:
    name = dup.data.materials[mi].name if mi < len(dup.data.materials) else str(mi)
    if 'twig' in name.lower():
        want = int(target * 0.86)
    elif 'bark' in name.lower() or 'trunk' in name.lower():
        want = int(target * 0.06)
    else:
        want = int(target * 0.08)
    want = max(400, min(want, len(dup.data.polygons)))
    if len(dup.data.polygons) > want:
        mod = dup.modifiers.new('dec', 'DECIMATE')
        mod.decimate_type = 'COLLAPSE'
        mod.ratio = want / max(1, len(dup.data.polygons))
        mod.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = dup
        bpy.ops.object.modifier_apply(modifier=mod.name)

# join everything back into one object
bpy.ops.object.select_all(action='DESELECT')
for dup, _ in per_mat:
    dup.select_set(True)
bpy.context.view_layer.objects.active = per_mat[0][0]
bpy.ops.object.join()
tree = bpy.context.view_layer.objects.active
tree.name = 'fir_tree'

# Alpha cards must be MASK, not BLEND: a forest of blended quads sorts wrongly
# and the crowns turn into flickering haze. MASK is order-independent and
# cheaper. Threshold is low because the twig texture is mostly transparent.
for mat in tree.data.materials:
    if mat and mat.blend_method == 'BLEND':
        mat.blend_method = 'CLIP'
        mat.alpha_threshold = 0.35
        mat.use_backface_culling = False

# --- normalise: origin at the trunk base, standing on y = 0 ------------------
# glTF import is Z-up in Blender. The exporter with +Y up will rotate it, so
# do the ground alignment in the pre-export orientation.
me = tree.data
mv = [v.co.copy() for v in me.vertices]
minz = min(c.z for c in mv)
cx = (min(c.x for c in mv) + max(c.x for c in mv)) / 2
cy = (min(c.y for c in mv) + max(c.y for c in mv)) / 2
for v in me.vertices:
    v.co.x -= cx
    v.co.y -= cy
    v.co.z -= minz

# The scan is a 19 m landmark fir; the game's tiles are 3.6 m and its houses
# about 6 m, so an unscaled tree would tower over the whole town. Normalise to
# a 7 m tree and let the scattering code vary it per instance.
raw_height = max(c.z for c in (v.co for v in me.vertices))
want_h = 7.0
k = want_h / raw_height
for v in me.vertices:
    v.co *= k
me.update()

report['out_tris'] = len(me.polygons)
report['height'] = want_h

os.makedirs(os.path.dirname(dst), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=dst,
    export_format='GLB',
    use_selection=True,
    export_apply=True,
    export_yup=True,
    export_materials='EXPORT',
    export_image_format='JPEG',
    export_jpeg_quality=85,
)
print('RESULT ' + json.dumps(report))
