import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")
mesh = bpy.data.objects['rp_carla_rigged_001_geo']

# Export an OBJ of nancy so we can use Blender's baker or UV project if needed
# Also let's inspect vertex colors or material slots
print("Material slots:", len(mesh.material_slots))
for slot in mesh.material_slots:
    print("Slot:", slot.name)
