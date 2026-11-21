import bpy
from PIL import Image

# Load original dif texture
orig_im = Image.open(r"C:\Users\pc\gta-web\godot\assets\people\nancy_rp_carla_rigged_001_dif.jpg").convert("RGBA")
W, H = orig_im.size

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb")
mesh = bpy.data.objects['rp_carla_rigged_001_geo']
uv_layer = mesh.data.uv_layers.active.data

# Let's inspect UV regions by printing bounding boxes for different parts
head_uvs = []
upper_uvs = [] # Z 0.85 to 1.35 (bodice / shirt / jacket)
skirt_uvs = [] # Z 0.70 to 0.85
leg_uvs = []   # Z 0.15 to 0.70
shoe_uvs = []  # Z < 0.15

for poly in mesh.data.polygons:
    cz = sum(mesh.data.vertices[v].co.z for v in poly.vertices) / len(poly.vertices)
    cy = sum(mesh.data.vertices[v].co.y for v in poly.vertices) / len(poly.vertices)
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
    min_u, max_u = min(u.x for u in uvs), max(u.x for u in uvs)
    min_v, max_v = min(u.y for u in uvs), max(u.y for u in uvs)
    print(f"{name} ({len(uvs)}): U=[{min_u:.3f}, {max_u:.3f}], V=[{min_v:.3f}, {max_v:.3f}]")

print_bbox("Head", head_uvs)
print_bbox("Upper", upper_uvs)
print_bbox("Skirt", skirt_uvs)
print_bbox("Legs", leg_uvs)
print_bbox("Shoes", shoe_uvs)
