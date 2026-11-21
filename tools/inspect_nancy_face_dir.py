import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")
mesh = bpy.data.objects['rp_carla_rigged_001_geo']

print("Face with max Z (top of head):")
top_vert = max(mesh.data.vertices, key=lambda v: v.co.z)
print("Top vertex:", top_vert.co.x, top_vert.co.y, top_vert.co.z)

# Find nose / face front:
head_verts = [v for v in mesh.data.vertices if v.co.z > 1.5]
min_y = min(v.co.y for v in head_verts)
max_y = max(v.co.y for v in head_verts)
print(f"Head Y range: min_y={min_y:.3f}, max_y={max_y:.3f}")
