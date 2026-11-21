import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

for obj in bpy.data.objects:
    if obj.type == 'MESH':
        zs = [v.co.z for v in obj.data.vertices]
        print(f"{obj.name:15s}: Z min={min(zs):.4f}, max={max(zs):.4f}, center={(min(zs)+max(zs))/2:.4f}")
