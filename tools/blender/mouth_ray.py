# tools/blender/mouth_ray.py — 张嘴（jawOpen=0.75）以后，从正前方往嘴里打几条射线，看先打到什么（牙？口腔壁？）
import bpy, sys
from mathutils import Vector
a = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a[0])
sc = bpy.context.scene
for o in list(sc.objects):
    if o.type == 'MESH' and o.name.startswith('Icosphere'): bpy.data.objects.remove(o)
keyed = [o for o in sc.objects if o.type == 'MESH' and o.data.shape_keys]
for o in keyed:
    for k in o.data.shape_keys.key_blocks[1:]: k.value = 0.75 if k.name == 'jawOpen' else 0.0
teeth = next(o for o in sc.objects if o.type == 'MESH' and any(m and m.name.endswith('_Teeth') for m in o.data.materials))
T = [teeth.matrix_world @ v.co for v in teeth.data.vertices]; mc = sum(T, Vector()) / len(T)
dg = bpy.context.evaluated_depsgraph_get()
for dz in (0.006, 0.003, 0.0, -0.003, -0.006, -0.01):
    for dx in (0.0, 0.012):
        o = mc + Vector((dx, -0.4, dz)); d = Vector((0, 1, 0))
        hits = []; org = o.copy()
        for _ in range(4):
            ok, loc, nrm, idx, ob, mat = sc.ray_cast(dg, org, d)
            if not ok: break
            mname = ob.data.materials[ob.data.polygons[idx].material_index].name if ob.data.materials else ''
            hits.append('%s@y%.4f(n%.2f,%.2f,%.2f)' % (mname, loc.y, nrm.x, nrm.y, nrm.z))
            org = loc + d * 0.0004
        print('RAY dz %+.3f dx %.3f :' % (dz, dx), ' -> '.join(hits))
