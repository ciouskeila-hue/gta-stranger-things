import bpy, addon_utils, os
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import HumanService

bpy.ops.wm.read_factory_settings(use_empty=True)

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
human.name = "Nancy_Body"

# Head / Eye mesh inspection
head_verts = [v.co for v in human.data.vertices if v.co.z > 1.1]
min_z = min(v.z for v in head_verts)
max_z = max(v.z for v in head_verts)
min_y = min(v.y for v in head_verts) # In Blender, Y is depth (-Y is front)
max_y = max(v.y for v in head_verts)
print(f"HEAD Z range: {min_z:.4f} to {max_z:.4f}")
print(f"HEAD Y range: {min_y:.4f} to {max_y:.4f} (most negative is front of face)")

eyes_path = r"C:\Users\pc\gta-web\tools\mh_assets\sys\eyes\high-poly\high-poly.mhclo"
eyes_obj = HumanService.add_mhclo_asset(eyes_path, human, asset_type="Eyes", subdiv_levels=0)
ey_min = min(v.co.y for v in eyes_obj.data.vertices)
ey_max = max(v.co.y for v in eyes_obj.data.vertices)
ez_min = min(v.co.z for v in eyes_obj.data.vertices)
ez_max = max(v.co.z for v in eyes_obj.data.vertices)
print(f"EYES default Y range: {ey_min:.4f} to {ey_max:.4f}")
print(f"EYES default Z range: {ez_min:.4f} to {ez_max:.4f}")

# Filter face vertices around eye height
eye_level_face = [v.co for v in human.data.vertices if 1.20 <= v.co.z <= 1.25 and abs(v.co.x) <= 0.06]
front_face_y = min(v.y for v in eye_level_face)
print(f"FRONT of face at eye height Y: {front_face_y:.4f}")
print(f"Delta needed for eyes to align with front face: {front_face_y - ey_min:.4f}")