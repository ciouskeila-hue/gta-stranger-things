import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

body = bpy.data.objects.get("Nancy_Body")
sweater = bpy.data.objects.get("Nancy_Sweater")

print("Body Z bounds in Blender:", min(v.co.z for v in body.data.vertices), max(v.co.z for v in body.data.vertices))
print("Sweater Z bounds in Blender:", min(v.co.z for v in sweater.data.vertices), max(v.co.z for v in sweater.data.vertices))
