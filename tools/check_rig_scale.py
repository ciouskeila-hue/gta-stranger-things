import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

arm = bpy.data.objects.get("Nancy_Rig")
body = bpy.data.objects.get("Nancy_Body")
sweater = bpy.data.objects.get("Nancy_Sweater")

head_bone = arm.data.bones.get("head")
print("Head bone rest head_local in Nancy_Rig space:", head_bone.head_local)
print("Sweater min/max Z:", min(v.co.z for v in sweater.data.vertices), max(v.co.z for v in sweater.data.vertices))
print("Armature scale:", arm.scale)
print("Body scale:", body.scale)
