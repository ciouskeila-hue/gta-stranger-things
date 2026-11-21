import bpy

# Inspect nancy.glb structure in Blender
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

print("=== OBJECTS IN GLB ===")
for obj in bpy.data.objects:
    print(f"Name: {obj.name}, Type: {obj.type}, Parent: {obj.parent.name if obj.parent else None}, Visible: {obj.visible_get()}")
    if obj.type == 'MESH':
        print(f"  Verts: {len(obj.data.vertices)}, Mats: {[m.name for m in obj.data.materials if m]}")
        for m in obj.modifiers:
            print(f"  Mod: {m.name} ({m.type})")