import bpy

glb_path = r"C:\Users\pc\gta-web\godot\assets\people\mike_fixed.glb"
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb_path)

for obj in bpy.context.scene.objects:
    print(f"Object: {obj.name} type={obj.type}")
    if obj.type == 'MESH':
        print(f"  Mesh vertices: {len(obj.data.vertices)}")
        zs = [v.co.z for v in obj.data.vertices]
        ys = [v.co.y for v in obj.data.vertices]
        xs = [v.co.x for v in obj.data.vertices]
        print(f"  X: [{min(xs):.3f}, {max(xs):.3f}] Y: [{min(ys):.3f}, {max(ys):.3f}] Z: [{min(zs):.3f}, {max(zs):.3f}]")
