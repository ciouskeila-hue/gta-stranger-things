import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")
mesh = bpy.data.objects['rp_carla_rigged_001_geo']
uv_layer = mesh.data.uv_layers.active.data

head_uvs = []
upper_uvs = []
skirt_uvs = []
leg_uvs = []
shoe_uvs = []

for poly in mesh.data.polygons:
    cz = sum(mesh.data.vertices[v].co.z for v in poly.vertices) / len(poly.vertices)
    for loop_idx in poly.loop_indices:
        uv = uv_layer[loop_idx].uv
        if cz > 1.38:
            head_uvs.append(uv)
        elif cz > 0.85:
            upper_uvs.append(uv)
        elif cz > 0.70:
            skirt_uvs.append(uv)
        elif cz > 0.15:
            leg_uvs.append(uv)
        else:
            shoe_uvs.append(uv)

def print_bbox(name, uvs):
    if not uvs: return
    min_u, max_u = min(u.x for u in uvs), max(u.x for u in uvs)
    min_v, max_v = min(u.y for u in uvs), max(u.y for u in uvs)
    print(f"{name} ({len(uvs)}): U=[{min_u:.3f}, {max_u:.3f}], V=[{min_v:.3f}, {max_v:.3f}]")

print_bbox("Head", head_uvs)
print_bbox("Upper", upper_uvs)
print_bbox("Skirt", skirt_uvs)
print_bbox("Legs", leg_uvs)
print_bbox("Shoes", shoe_uvs)
