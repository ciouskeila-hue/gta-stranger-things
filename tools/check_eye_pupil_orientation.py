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
eyes_path = base + r"\sys\eyes\high-poly\high-poly.mhclo"
eyes_obj = HumanService.add_mhclo_asset(eyes_path, human, asset_type="Eyes", subdiv_levels=0, set_up_rigging=False)
bm = bmesh.new()
bm.from_mesh(eyes_obj.data)
uv_lay = bm.loops.layers.uv.active

# Let's inspect where the iris vertices are!
# In the brownlight_eye.png texture, the iris is in the center of the texture.
# What are the UV coordinates of the iris, pupil, and sclera?
# For each vertex, let's see its (x, y, z) and its UV.
left_eye = [v for v in bm.verts if v.co.x > 0.01 and any(l[uv_lay].uv.x < 0.85 for l in v.link_loops)]
print("LEFT EYE VERTICES (non-cornea):", len(left_eye))
# Find vertex closest to iris center (where is the pupil?)
# In brownlight_eye.png, let's check UV bounds
uvs = [(v, l[uv_lay].uv.x, l[uv_lay].uv.y) for v in left_eye for l in v.link_loops]
print("LEFT EYE UV U range:", min(u[1] for u in uvs), max(u[1] for u in uvs))
print("LEFT EYE UV V range:", min(u[2] for u in uvs), max(u[2] for u in uvs))

# What vertex is at the frontmost point of the eye? (negative Y is front in Blender)
front_v = min(left_eye, key=lambda v: v.co.y)
print(f"FRONT-MOST VERTEX OF EYE: co=({front_v.co.x:.4f}, {front_v.co.y:.4f}, {front_v.co.z:.4f})")
for l in front_v.link_loops:
    print(f"   UV of front-most: ({l[uv_lay].uv.x:.4f}, {l[uv_lay].uv.y:.4f})")

# What vertex has UV near center of eye texture?
center_uv_v = min(left_eye, key=lambda v: min((l[uv_lay].uv.x - 0.25)**2 + (l[uv_lay].uv.y - 0.5)**2 for l in v.link_loops))
print(f"PUPIL/IRIS CENTER VERTEX: co=({center_uv_v.co.x:.4f}, {center_uv_v.co.y:.4f}, {center_uv_v.co.z:.4f})")
for l in center_uv_v.link_loops:
    print(f"   UV of iris center: ({l[uv_lay].uv.x:.4f}, {l[uv_lay].uv.y:.4f})")
