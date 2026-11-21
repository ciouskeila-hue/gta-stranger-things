import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")
mesh = bpy.data.objects['rp_carla_rigged_001_geo']
uv_layer = mesh.data.uv_layers.active.data

# Let's inspect polygons:
# For each poly, get its 3D center (cx, cy, cz), normal, area, loop UVs
with open(r"C:\Users\pc\gta-web\tools\nancy_detailed_polys.txt", "w") as f:
    for idx, poly in enumerate(mesh.data.polygons):
        cz = sum(mesh.data.vertices[v].co.z for v in poly.vertices) / len(poly.vertices)
        cy = sum(mesh.data.vertices[v].co.y for v in poly.vertices) / len(poly.vertices)
        cx = sum(mesh.data.vertices[v].co.x for v in poly.vertices) / len(poly.vertices)
        ny = poly.normal.y
        nz = poly.normal.z
        nx = poly.normal.x
        uvs = [uv_layer[i].uv for i in poly.loop_indices]
        uv_str = " ".join(f"{u.x:.5f},{u.y:.5f}" for u in uvs)
        f.write(f"{idx} {cx:.3f} {cy:.3f} {cz:.3f} {nx:.3f} {ny:.3f} {nz:.3f} {uv_str}\n")

print(f"Exported {len(mesh.data.polygons)} detailed polygons.")
