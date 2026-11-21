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

# Load clothes and eyes BEFORE rig so everything is in standard rest pose!
base = r"C:\Users\pc\gta-web\tools\mh_assets"
eyes_path = base + r"\sys\eyes\high-poly\high-poly.mhclo"
eyes_obj = HumanService.add_mhclo_asset(eyes_path, human, asset_type="Eyes", subdiv_levels=0)
eyes_obj.name = "Nancy_Eyes"

sw_path = base + r"\shirts01\clothes\toigo_fisherman_sweater\toigo_fisherman_sweater.mhclo"
sw_obj = HumanService.add_mhclo_asset(sw_path, human, asset_type="Clothes", subdiv_levels=0)
sw_obj.name = "Nancy_Sweater"

pa_path = base + r"\pants01\clothes\cortu_jeans_shorts\cortu_jeans_shorts.mhclo"
pa_obj = HumanService.add_mhclo_asset(pa_path, human, asset_type="Clothes", subdiv_levels=0)
pa_obj.name = "Nancy_Pants"

sh_path = base + r"\shoes01\clothes\toigo_ballet_flats\toigo_ballet_flats.mhclo"
sh_obj = HumanService.add_mhclo_asset(sh_path, human, asset_type="Clothes", subdiv_levels=0)
sh_obj.name = "Nancy_Shoes"

ha_path = base + r"\sys\hair\bob02\bob02.mhclo"
ha_obj = HumanService.add_mhclo_asset(ha_path, human, asset_type="Hair", subdiv_levels=0)
ha_obj.name = "Nancy_Hair"

# Now add rig to human:
armature = HumanService.add_builtin_rig(human, "game_engine")
armature.name = "Nancy_Rig"

print("Rig added!")
print("Armature scale:", armature.scale)
print("Pose bones in armature:", len(armature.pose.bones))
for pb in armature.pose.bones:
    if pb.scale != bpy.mathutils.Vector((1,1,1)):
        print(f"Bone {pb.name} scaled: {pb.scale}")
    if pb.location != bpy.mathutils.Vector((0,0,0)):
        print(f"Bone {pb.name} location: {pb.location}")