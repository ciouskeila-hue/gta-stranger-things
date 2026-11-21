import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")
mesh = bpy.data.objects['rp_carla_rigged_001_geo']

print("Mesh name:", mesh.name)
print("UV layers:", len(mesh.data.uv_layers))
uv_layer = mesh.data.uv_layers.active.data
print("Total UV loops:", len(uv_layer))

regions = {'head': [], 'torso': [], 'legs': [], 'shoes': []}
for poly in mesh.data.polygons:
    z = sum(mesh.data.vertices[v].co.z for v in poly.vertices) / len(poly.vertices)
    for loop_idx in poly.loop_indices:
        uv = uv_layer[loop_idx].uv
        if z > 1.4:
            regions['head'].append(uv)
        elif z > 0.85:
            regions['torso'].append(uv)
        elif z > 0.2:
            regions['legs'].append(uv)
        else:
            regions['shoes'].append(uv)

for r, uvs in regions.items():
    if uvs:
        min_u = min(u.x for u in uvs)
        max_u = max(u.x for u in uvs)
        min_v = min(u.y for u in uvs)
        max_v = max(u.y for u in uvs)
        print(f"Region {r} ({len(uvs)} UVs): U=[{min_u:.3f}, {max_u:.3f}], V=[{min_v:.3f}, {max_v:.3f}]")
