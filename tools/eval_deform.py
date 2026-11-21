import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

arm = bpy.data.objects.get("Nancy_Rig")
body = bpy.data.objects.get("Nancy_Body")
sweater = bpy.data.objects.get("Nancy_Sweater")

def eval_mesh_z(obj):
    dg = bpy.context.evaluated_depsgraph_get()
    obj_eval = obj.evaluated_get(dg)
    mesh = obj_eval.to_mesh()
    zs = [(obj_eval.matrix_world @ v.co).z for v in mesh.vertices]
    obj_eval.to_mesh_clear()
    return min(zs), max(zs)

print("Rest Z bounds:")
print("  Body:", eval_mesh_z(body))
print("  Sweater:", eval_mesh_z(sweater))

# Now rotate upperarm_l in pose mode by 45 degrees
bpy.context.view_layer.objects.active = arm
arm.pose.bones["upperarm_l"].rotation_euler.x = 0.785
print("Posed Z bounds:")
print("  Body:", eval_mesh_z(body))
print("  Sweater:", eval_mesh_z(sweater))
