"""Decimate a Poly Haven tree to a browser budget, keeping leaf cards dense.

The source packs a single mesh with two alpha-card materials (leaves, branch
tips). A proportional split starves them, so budget by role the same way the
fir script does.

Run: blender -b --python decimate_tree2.py -- <in> <out.glb> [targetTris] [heightM]
"""
import bpy, bmesh, sys, os, json

argv = sys.argv[sys.argv.index('--') + 1:]
src, dst = argv[0], argv[1]
target = int(argv[2]) if len(argv) > 2 else 22000
want_h = float(argv[3]) if len(argv) > 3 else 0.0   # 0 = keep native height

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)

meshes = [o for o in bpy.data.objects if o.type == 'MESH']
meshes.sort(key=lambda o: o.name)
keep = meshes[0]
for o in meshes[1:]:
    bpy.data.objects.remove(o, do_unlink=True)

me = keep.data
total = len(me.polygons)
by_mat = {}
for f in me.polygons:
    by_mat.setdefault(f.material_index, 0)
    by_mat[f.material_index] += 1

report = {'src_tris': total, 'target': target, 'regions': [], 'materials': [m.name for m in me.materials]}

def budget_for(name):
    n = name.lower()
    # In this asset the "leaves" region is a dense mesh of thin twigs capped
    # with leaf cards, not a handful of billboards. Collapsing it to 20% wipes
    # the foliage out entirely, so it has to take almost the whole budget.
    if 'leaves' in n or 'leaf' in n:
        return 0.92
    if 'branch' in n or 'bark' in n or 'trunk' in n:
        return 0.06
    return 0.02

per_mat = []
for mi in by_mat:
    dup = keep.copy()
    dup.data = keep.data.copy()
    bpy.context.collection.objects.link(dup)
    b2 = bmesh.new()
    b2.from_mesh(dup.data)
    b2.faces.ensure_lookup_table()
    kill = [f for f in b2.faces if f.material_index != mi]
    bmesh.ops.delete(b2, geom=kill, context='FACES')
    b2.to_mesh(dup.data)
    b2.free()
    per_mat.append((dup, mi))

bpy.data.objects.remove(keep, do_unlink=True)

for dup, mi in per_mat:
    name = dup.data.materials[mi].name if mi < len(dup.data.materials) else str(mi)
    want = max(400, int(target * budget_for(name)))
    have = len(dup.data.polygons)
    want = min(want, have)
    report['regions'].append({'material': name, 'faces': have, 'budget': want})
    if have > want:
        mod = dup.modifiers.new('dec', 'DECIMATE')
        mod.decimate_type = 'COLLAPSE'
        mod.ratio = want / max(1, have)
        mod.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = dup
        bpy.ops.object.modifier_apply(modifier=mod.name)

bpy.ops.object.select_all(action='DESELECT')
for dup, _ in per_mat:
    dup.select_set(True)
bpy.context.view_layer.objects.active = per_mat[0][0]
bpy.ops.object.join()
tree = bpy.context.view_layer.objects.active
tree.name = 'tree'

me = tree.data
mv = [v.co.copy() for v in me.vertices]
minz = min(c.z for c in mv)
cx = (min(c.x for c in mv) + max(c.x for c in mv)) / 2
cy = (min(c.y for c in mv) + max(c.y for c in mv)) / 2
for v in me.vertices:
    v.co.x -= cx
    v.co.y -= cy
    v.co.z -= minz

native_h = max(c.z for c in (v.co for v in me.vertices))
if want_h > 0:
    k = want_h / native_h
    for v in me.vertices:
        v.co *= k
me.update()
report['native_h'] = round(native_h, 2)
report['out_h'] = round(want_h if want_h > 0 else native_h, 2)
report['out_tris'] = len(me.polygons)

# alpha cards -> MASK so the player can walk through a forest without sorting
# artefacts; the exporter is unreliable here, glb_fix_tree.js patches the JSON.
for mat in tree.data.materials:
    if mat and mat.blend_method == 'BLEND':
        mat.blend_method = 'CLIP'
        mat.alpha_threshold = 0.38

os.makedirs(os.path.dirname(dst), exist_ok=True)
# AUTO, not JPEG: JPEG has no alpha channel, so forcing it silently threw away
# the leaf texture's transparency and every card rendered as an opaque smear.
# AUTO keeps PNG for the images that actually carry alpha.
bpy.ops.export_scene.gltf(
    filepath=dst, export_format='GLB', use_selection=True, export_apply=True,
    export_yup=True, export_materials='EXPORT', export_image_format='AUTO',
    export_jpeg_quality=85,
)
print('RESULT ' + json.dumps(report))
