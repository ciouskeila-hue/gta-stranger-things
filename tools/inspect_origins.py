import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

body = bpy.data.objects.get("Nancy_Body")
sweater = bpy.data.objects.get("Nancy_Sweater")

print("Body vertex count:", len(body.data.vertices))
print("Sweater vertex count:", len(sweater.data.vertices))
print("Body bounding box (Z):", min(v.co.z for v in body.data.vertices), "to", max(v.co.z for v in body.data.vertices))
print("Sweater bounding box (Z):", min(v.co.z for v in sweater.data.vertices), "to", max(v.co.z for v in sweater.data.vertices))
print("Pelvis Z in rig:", bpy.data.objects.get("Nancy_Rig").data.bones.get("pelvis").head_local.z)
