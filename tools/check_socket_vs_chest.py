import bpy, addon_utils, bmesh, os
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import HumanService

bpy.ops.wm.read_factory_settings(use_empty=True)
base = r"C:\Users\pc\gta-web\tools\mh_assets"

macro = {
    "gender": 1.0, "age": 0.22, "muscle": 0.16, "weight": 0.12,
    "proportions": 0.5, "height": 0.38, "cupsize": 0.28, "firmness": 0.65,
    "race": {"caucasian": 1.0, "asian": 0.0, "african": 0.0}
}
human = HumanService.create_human(
    mask_helpers=True, detailed_helpers=False,
    extra_vertex_groups=True, feet_on_ground=True, scale=0.1,
    macro_detail_dict=macro
)
body_vg = human.vertex_groups.get("body")
bm = bmesh.new()
bm.from_mesh(human.data)
dlayer = bm.verts.layers.deform.active
del_h = [v for v in bm.verts if not (body_vg.index in v[dlayer] and v[dlayer][body_vg.index] > 0.5)]
bmesh.ops.delete(bm, geom=del_h, context='VERTS')

# Find vertices around the eye sockets:
# In the base mesh, what are the vertices forming the opening of the eye?
# Eyelids vertices are around X in [0.015, 0.045], Y around front face, Z around eyes
eye_opening_verts = [v for v in bm.verts if 0.015 <= v.co.x <= 0.045 and v.co.z > 1.45]
print("BASE HUMAN EYE REGION VERTS (> 1.45m):", len(eye_opening_verts))
if eye_opening_verts:
    xs = [v.co.x for v in eye_opening_verts]
    ys = [v.co.y for v in eye_opening_verts]
    zs = [v.co.z for v in eye_opening_verts]
    print(f"X: {min(xs):.4f} .. {max(xs):.4f}")
    print(f"Y: {min(ys):.4f} .. {max(ys):.4f}")
    print(f"Z: {min(zs):.4f} .. {max(zs):.4f}")

# Check if there are any vertices in body mesh with Z around 1.22
low_verts = [v for v in bm.verts if 0.015 <= v.co.x <= 0.045 and 1.15 <= v.co.z <= 1.30]
print("BASE HUMAN REGION VERTS (1.15m .. 1.30m, chest level):", len(low_verts))
if low_verts:
    zs = [v.co.z for v in low_verts]
    print(f"Z: {min(zs):.4f} .. {max(zs):.4f}")
