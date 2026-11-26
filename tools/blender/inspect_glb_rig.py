# 检查 glb 的骨骼名 / 数量 / 朝向 / 脚底高度 / 三角面数
#   blender -b --factory-startup --python inspect_glb_rig.py -- a.glb [b.glb ...]
import bpy, sys
from mathutils import Vector
for path in sys.argv[sys.argv.index('--') + 1:]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    dg = bpy.context.evaluated_depsgraph_get()
    arms = [o for o in bpy.context.scene.objects if o.type == 'ARMATURE']
    ms = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    tris = 0; zs = []; ys = []; xs = []
    for o in ms:
        e = o.evaluated_get(dg); me = e.to_mesh(); me.calc_loop_triangles(); tris += len(me.loop_triangles)
        for v in me.vertices:
            w = o.matrix_world @ v.co; xs.append(w.x); ys.append(w.y); zs.append(w.z)
        e.to_mesh_clear()
    print('INSPECT', path)
    print('  meshes', [(o.name, len(o.data.vertices)) for o in ms])
    print('  tris', tris, 'bbox x', round(min(xs), 3), round(max(xs), 3), 'y', round(min(ys), 3), round(max(ys), 3), 'z', round(min(zs), 3), round(max(zs), 3))
    for a in arms:
        bn = [b.name for b in a.data.bones]
        print('  armature', a.name, 'bones', len(bn), 'obj rot', tuple(round(x, 3) for x in a.rotation_euler), 'scale', tuple(round(x, 3) for x in a.scale))
        print('  bones:', ' '.join(bn))
        for nm in ('mixamorig:Hips', 'mixamorig:Head', 'mixamorig:LeftFoot', 'mixamorig:LeftToeBase', 'mixamorig:LeftHand'):
            b = a.pose.bones.get(nm)
            if b: print('   ', nm, 'head', tuple(round(x, 3) for x in (a.matrix_world @ b.head)), 'tail', tuple(round(x, 3) for x in (a.matrix_world @ b.tail)))
        # 朝向：脚尖相对脚踝的方向（Blender 坐标；glTF 导入后 -Y 为 glTF +Z）
        f = a.pose.bones.get('mixamorig:LeftFoot'); t = a.pose.bones.get('mixamorig:LeftToeBase')
        if f and t: print('   toe dir', tuple(round(x, 3) for x in ((a.matrix_world @ t.head) - (a.matrix_world @ f.head)).normalized()))
        l = a.pose.bones.get('mixamorig:LeftHand')
        if l: print('   left hand x', round((a.matrix_world @ l.head).x, 3))
