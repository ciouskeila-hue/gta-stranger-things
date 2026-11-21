import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

body = bpy.data.objects.get("Nancy_Body")
sweater = bpy.data.objects.get("Nancy_Sweater")

def get_z_bounds(obj):
    zs = [(obj.matrix_world @ v.co).z for v in obj.data.vertices]
    return min(zs), max(zs)

print("BODY Z BOUNDS IN BLENDER:", get_z_bounds(body))
print("SWEATER Z BOUNDS IN BLENDER:", get_z_bounds(sweater))
