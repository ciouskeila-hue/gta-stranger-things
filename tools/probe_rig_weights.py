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

# Load assets BEFORE adding rig!
base = r"C:\Users\pc\gta-web\tools\mh_assets"
eyes_obj = HumanService.add_mhclo_asset(base + r"\sys\eyes\high-poly\high-poly.mhclo", human, asset_type="Eyes", subdiv_levels=0)
eyes_obj.name = "Nancy_Eyes"

sw_obj = HumanService.add_mhclo_asset(base + r"\shirts01\clothes\toigo_fisherman_sweater\toigo_fisherman_sweater.mhclo", human, asset_type="Clothes", subdiv_levels=0)
sw_obj.name = "Nancy_Sweater"

pa_obj = HumanService.add_mhclo_asset(base + r"\pants01\clothes\cortu_jeans_shorts\cortu_jeans_shorts.mhclo", human, asset_type="Clothes", subdiv_levels=0)
pa_obj.name = "Nancy_Pants"

sh_obj = HumanService.add_mhclo_asset(base + r"\shoes01\clothes\toigo_ballet_flats\toigo_ballet_flats.mhclo", human, asset_type="Clothes", subdiv_levels=0)
sh_obj.name = "Nancy_Shoes"

ha_obj = HumanService.add_mhclo_asset(base + r"\sys\hair\bob02\bob02.mhclo", human, asset_type="Hair", subdiv_levels=0)
ha_obj.name = "Nancy_Hair"

print("Before rig, Eyes Y range:", min(v.co.y for v in eyes_obj.data.vertices), "to", max(v.co.y for v in eyes_obj.data.vertices))
print("Before rig, Eyes Z range:", min(v.co.z for v in eyes_obj.data.vertices), "to", max(v.co.z for v in eyes_obj.data.vertices))

# Add rig
armature = HumanService.add_builtin_rig(human, "game_engine")
armature.name = "Nancy_Rig"

# Bind clothes and eyes to armature using HumanService / rig parenting
for obj in [eyes_obj, sw_obj, pa_obj, sh_obj, ha_obj]:
    HumanService.add_armature_modifier(obj, armature)
    print(f"Bound {obj.name} to {armature.name}")

# Now check evaluated mesh Z range for Eyes!
deps = bpy.context.evaluated_depsgraph_get()
ev_eyes = eyes_obj.evaluated_get(deps)
ev_emesh = ev_eyes.to_mesh()
print("Evaluated Eyes Z range:", min(v.co.z for v in ev_emesh.vertices), "to", max(v.co.z for v in ev_emesh.vertices))
ev_eyes.to_mesh_clear()