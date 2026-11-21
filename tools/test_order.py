import bpy, addon_utils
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
human.name = "Nancy_Body"

# Load sweater BEFORE rig
sweater_path = base + r"\shirts01\clothes\toigo_fisherman_sweater\toigo_fisherman_sweater.mhclo"
sweater = HumanService.add_mhclo_asset(sweater_path, human, asset_type="Clothes", subdiv_levels=0, set_up_rigging=False)

print("Sweater min/max Z before rig:", min(v.co.z for v in sweater.data.vertices), max(v.co.z for v in sweater.data.vertices))
print("Body min/max Z before rig:", min(v.co.z for v in human.data.vertices), max(v.co.z for v in human.data.vertices))
