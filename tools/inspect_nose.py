import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")
mesh = bpy.data.objects['rp_carla_rigged_001_geo']
uv_layer = mesh.data.uv_layers.active.data

# Let's find vertices around nose: max Z > 1.5, abs(X) < 0.03
nose_verts = [v for v in mesh.data.vertices if 1.52 < v.co.z < 1.58 and abs(v.co.x) < 0.03]
print("Nose candidates Y:", [f"{v.co.y:.3f}" for v in nose_verts])

# Find UV triangles for nose
nose_indices = {v.index for v in nose_verts}
for poly in mesh.data.polygons:
    if any(vi in nose_indices for vi in poly.vertices):
        cy = sum(mesh.data.vertices[v].co.y for v in poly.vertices)/len(poly.vertices)
        uvs = [uv_layer[i].uv for i in poly.loop_indices]
        print(f"Nose poly cy={cy:.3f}: {[f'({u.x:.3f},{u.y:.3f})' for u in uvs]}")
        break
