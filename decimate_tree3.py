"""Aggressive LOD for a Poly Haven tree.

Collapse decimation bottoms out on this asset: the leaves are ~1.9M individual
leaf cards, so a 0.4% ratio leaves tens of thousands of triangles no matter
what — every card needs at least one triangle. What actually costs money is the
count of separate cards, so:

  1. dissolve / merge coincident verts to weld the card soup
  2. planar decimate at a generous angle, which fuses coplanar cards
  3. delete the smallest surviving leaf cards outright
  4. collapse the trunk and branches to a small budget

Run: blender -b --python decimate_tree3.py -- <in> <out.glb> [leafTris] [heightM]
"""
import bpy, bmesh, sys, os, json
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1:]
src, dst = argv[0], argv[1]
leaf_budget = int(argv[2]) if len(argv) > 2 else 1600
want_h = float(argv[3]) if len(argv) > 3 else 0.0

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)

meshes = sorted([o for o in bpy.data.objects if o.type == 'MESH'], key=lambda o: o.name)
keep = meshes[0]
for o in meshes[1:]:
    bpy.data.objects.remove(o, do_unlink=True)

me = keep.data
report = {'src_tris': len(me.polygons), 'materials': [m.name for m in me.materials], 'regions': []}

def is_leaf(name):
    # Only the card/needle shell. "bark" and "branch" are wood: they are far
    # fewer faces and carry the silhouette, so they get a plain collapse.
    n = name.lower()
    return 'leaf' in n or 'leaves' in n or 'needle' in n or 'twig' in n

per_mat = []
for mi in range(len(me.materials)):
    dup = keep.copy()
    dup.data = keep.data.copy()
    bpy.context.collection.objects.link(dup)
    b2 = bmesh.new()
    b2.from_mesh(dup.data)
    b2.faces.ensure_lookup_table()
    kill = [f for f in b2.faces if f.material_index != mi]
    bmesh.ops.delete(b2, geom=kill, context='FACES')
    bmesh.ops.delete(b2, geom=[v for v in b2.verts if not v.link_faces], context='VERTS')
    b2.to_mesh(dup.data)
    b2.free()
    per_mat.append((dup, mi))

bpy.data.objects.remove(keep, do_unlink=True)

def drop_smallest(obj, budget):
    """Delete the smallest faces until the mesh fits the budget."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    excess = len(bm.faces) - budget
    if excess > 0:
        faces = sorted(bm.faces, key=lambda f: f.calc_area())
        bmesh.ops.delete(bm, geom=faces[:excess], context='FACES')
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.to_mesh(obj.data)
    bm.free()


def apply_decimate(obj, kind, **kw):
    mod = obj.modifiers.new('d', 'DECIMATE')
    mod.decimate_type = kind
    for k, v in kw.items():
        setattr(mod, k, v)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)

for dup, mi in per_mat:
    name = dup.data.materials[mi].name if mi < len(dup.data.materials) else str(mi)
    before = len(dup.data.polygons)
    if is_leaf(name):
        # weld the card soup, then fuse coplanar cards; no ratio-based
        # collapse, it cannot reach the budget on disconnected quads
        bpy.context.view_layer.objects.active = dup
        merge = dup.modifiers.new('m', 'WELD')
        merge.merge_threshold = 0.002
        bpy.ops.object.modifier_apply(modifier=merge.name)
        apply_decimate(dup, 'DISSOLVE', angle_limit=0.12, use_dissolve_boundaries=True)
        mid = len(dup.data.polygons)
        # still over budget? drop the smallest cards (leaf cards are isolated
        # shells; deleting by area removes the fringe first and keeps the mass)
        if mid > leaf_budget:
            bm = bmesh.new()
            bm.from_mesh(dup.data)
            faces = sorted(bm.faces, key=lambda f: f.calc_area())
            excess = mid - leaf_budget
            bmesh.ops.delete(bm, geom=faces[:excess], context='FACES')
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
            bm.to_mesh(dup.data)
            bm.free()
    else:
        budget = max(200, min(int(argv[4]) if len(argv) > 4 else 900, int(before * 0.10)))
        if before > budget:
            apply_decimate(dup, 'COLLAPSE', ratio=budget / before, use_collapse_triangulate=True)
        # Collapse bottoms out on shells that are not watertight (this asset's
        # bark is a pile of loose strips), so fall back to culling the smallest
        # faces rather than shipping 4x the budget.
        if len(dup.data.polygons) > budget * 1.5:
            drop_smallest(dup, budget)
    report['regions'].append({'material': name, 'before': before, 'after': len(dup.data.polygons)})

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
native_h = max(v.co.z for v in me.vertices)
if want_h > 0:
    k = want_h / native_h
    for v in me.vertices:
        v.co *= k
me.update()

report['native_h'] = round(native_h, 2)
report['out_h'] = round(want_h if want_h > 0 else native_h, 2)
report['out_tris'] = len(me.polygons)

os.makedirs(os.path.dirname(dst), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=dst, export_format='GLB', use_selection=True, export_apply=True,
    export_yup=True, export_materials='EXPORT', export_image_format='AUTO',
    export_jpeg_quality=85,
)
print('RESULT ' + json.dumps(report))