import bpy, addon_utils
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import HumanService

bpy.ops.wm.read_factory_settings(use_empty=True)
base = r"C:\Users\pc\gta-web\tools\mh_assets"

# Test WITHOUT feet_on_ground
human = HumanService.create_human(
    mask_helpers=True, detailed_helpers=False,
    extra_vertex_groups=True, feet_on_ground=False, scale=0.1
)
print("WITHOUT feet_on_ground:")
print("  Body min/max Z:", min(v.co.z for v in human.data.vertices), max(v.co.z for v in human.data.vertices))

arm = HumanService.add_builtin_rig(human, "game_engine")
print("  Rig head bone:", arm.data.bones.get("head").head_local.z)
print("  Rig foot bone:", arm.data.bones.get("foot_l").head_local.z)

sweater_path = base + r"\shirts01\clothes\toigo_fisherman_sweater\toigo_fisherman_sweater.mhclo"
sweater = HumanService.add_mhclo_asset(sweater_path, human, asset_type="Clothes", subdiv_levels=0, set_up_rigging=True)
print("  Sweater min/max Z:", min(v.co.z for v in sweater.data.vertices), max(v.co.z for v in sweater.data.vertices))
