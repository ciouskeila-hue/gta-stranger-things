import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

body = bpy.data.objects.get("Nancy_Body")
sweater = bpy.data.objects.get("Nancy_Sweater")

# Check if vertices of sweater have 0 thickness or are collapsed in Y (depth):
print("Sweater Y extents:", min(v.co.y for v in sweater.data.vertices), max(v.co.y for v in sweater.data.vertices))
print("Body Y extents:", min(v.co.y for v in body.data.vertices), max(v.co.y for v in body.data.vertices))

# Check vertex coordinates of sweater:
print("First 5 sweater vertices:", [v.co for v in sweater.data.vertices[:5]])
