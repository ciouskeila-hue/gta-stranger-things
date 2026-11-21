import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")
mesh = bpy.data.objects['rp_carla_rigged_001_geo']
uv_layer = mesh.data.uv_layers.active.data

# Let's inspect vertices, their coordinates, polygon orientations, and where front/back are
# In Blender coordinate system: Z is up, Y is fwd/back, X is left/right
print("Vertex count:", len(mesh.data.vertices))
# Check bounding box
xs = [v.co.x for v in mesh.data.vertices]
ys = [v.co.y for v in mesh.data.vertices]
zs = [v.co.z for v in mesh.data.vertices]
print(f"X: [{min(xs):.3f}, {max(xs):.3f}], Y: [{min(ys):.3f}, {max(ys):.3f}], Z: [{min(zs):.3f}, {max(zs):.3f}]")

# Let's sample polygons on front vs back
# front has Y > 0 or Y < 0? Let's check face normal of chest
front_polys = [p for p in mesh.data.polygons if sum(mesh.data.vertices[v].co.z for v in p.vertices)/len(p.vertices) > 1.0 and sum(mesh.data.vertices[v].co.z for v in p.vertices)/len(p.vertices) < 1.3]
print(f"Chest/torso polygons count: {len(front_polys)}")
avg_ny = sum(p.normal.y for p in front_polys)/len(front_polys)
print(f"Torso avg normal Y: {avg_ny:.3f}")
# Let's inspect where the front chest UVs land vs back UVs
for p in front_polys[:10]:
    cy = sum(mesh.data.vertices[v].co.y for v in p.vertices)/len(p.vertices)
    cz = sum(mesh.data.vertices[v].co.z for v in p.vertices)/len(p.vertices)
    ny = p.normal.y
    uvs = [uv_layer[i].uv for i in p.loop_indices]
    uv_str = ", ".join(f"({u.x:.3f},{u.y:.3f})" for u in uvs)
    print(f"poly normal.y={ny:+.2f} cy={cy:+.2f} cz={cz:.2f}: {uv_str}")
