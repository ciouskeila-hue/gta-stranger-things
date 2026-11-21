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
armature = HumanService.add_builtin_rig(human, "game_engine")
armature.name = "Nancy_Rig"

eyes_path = r"C:\Users\pc\gta-web\tools\mh_assets\sys\eyes\high-poly\high-poly.mhclo"
eyes_obj = HumanService.add_mhclo_asset(eyes_path, human, asset_type="Eyes", subdiv_levels=0)
print("Before move:", eyes_obj.data.vertices[0].co)
for v in eyes_obj.data.vertices:
    v.co.y -= 0.024
eyes_obj.data.update()
print("After move:", eyes_obj.data.vertices[0].co)

# Check modifiers on eyes_obj
print("Eyes modifiers:", [m.type for m in eyes_obj.modifiers])