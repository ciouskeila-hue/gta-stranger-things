import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

body = bpy.data.objects.get("Nancy_Body")
sweater = bpy.data.objects.get("Nancy_Sweater")

b_zs = [v.co.z for v in body.data.vertices]
s_zs = [v.co.z for v in sweater.data.vertices]
print("Body Z in GLB:", min(b_zs), max(b_zs))
print("Sweater Z in GLB:", min(s_zs), max(s_zs))
