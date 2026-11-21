import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")
for o in bpy.data.objects:
    print("Object:", o.name, o.type)
    if o.type == 'MESH':
        print("  polygons:", len(o.data.polygons), "vertices:", len(o.data.vertices))
