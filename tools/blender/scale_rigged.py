# tools/blender/scale_rigged.py — rigged glb (any raw scale/orientation) -> canonical meters, same convention as cut_mouth.py (fwd, height)
#   blender -b --factory-startup --python tools/blender/scale_rigged.py -- <in.glb> <out.glb> <fwd:-y|+x|-x|+y> <height_m>
import bpy, sys, os, math
from mathutils import Matrix
a = sys.argv[sys.argv.index('--') + 1:]
src, out, fwd, ht = a[0], a[1], a[2], float(a[3])
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
sc = bpy.context.scene
tops = [o for o in sc.objects if o.parent is None]
ROT = {'-y': Matrix.Identity(4), '+x': Matrix.Rotation(math.radians(-90), 4, 'Z'), '-x': Matrix.Rotation(math.radians(90), 4, 'Z'), '+y': Matrix.Rotation(math.radians(180), 4, 'Z')}[fwd]
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get(); P = []
for o in sc.objects:
    if o.type == 'MESH' and len(o.data.vertices) > 50:
        e = o.evaluated_get(dg); m = e.to_mesh(); P += [o.matrix_world @ v.co for v in m.vertices]; e.to_mesh_clear()
zmin = min(p.z for p in P); S = ht / (max(p.z for p in P) - zmin)
M = Matrix.Translation((0, 0, -zmin * S)) @ Matrix.Scale(S, 4) @ ROT
E = bpy.data.objects.new('canon', None); sc.collection.objects.link(E); E.matrix_world = M
for o in tops: o.parent = E; o.matrix_parent_inverse = Matrix.Identity(4)
bpy.context.view_layer.update()
bpy.ops.object.select_all(action='DESELECT')
for o in sc.objects:
    if o.type in ('MESH', 'ARMATURE'): o.select_set(True)
bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
for o in sc.objects:
    if o.type in ('MESH', 'ARMATURE'): o.select_set(True)
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_skins=True, export_animations=False, export_apply=False, export_yup=True, export_image_format='AUTO')
print('SR scale', round(S, 4), 'exported', out, round(os.path.getsize(out) / 1048576, 2), 'MB')
