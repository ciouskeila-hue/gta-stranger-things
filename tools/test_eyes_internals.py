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
eyes_obj.name = "Nancy_Eyes"

print("Shape keys on eyes:", eyes_obj.data.shape_keys)
print("Modifiers on eyes:", [m.name for m in eyes_obj.modifiers])
for m in eyes_obj.modifiers:
    print("Mod:", m.name, m.type)

# Let's inspect vertex groups on eyes_obj
print("Vertex groups:", [vg.name for vg in eyes_obj.vertex_groups])