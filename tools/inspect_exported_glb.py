import bpy

# Load the exported GLB in Blender to inspect scene hierarchy and scales
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")

print("--- IMPORTED OBJECTS IN BLENDER ---")
for obj in bpy.data.objects:
    print(f"OBJ: {obj.name}, type={obj.type}, parent={obj.parent.name if obj.parent else None}")
    print(f"   loc={obj.location}, rot={obj.rotation_euler}, scale={obj.scale}")
    if obj.type == 'MESH':
        print(f"   verts={len(obj.data.vertices)}, dims={obj.dimensions}")
        for mod in obj.modifiers:
            print(f"   mod: {mod.name}, type={mod.type}")
            if mod.type == 'ARMATURE':
                print(f"       armature target={mod.object.name if mod.object else None}")
