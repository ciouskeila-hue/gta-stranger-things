import bpy, addon_utils, os
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import HumanService, ClothesService
from bl_ext.user_default.mpfb.entities.mhclo import Mhclo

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

base = r"C:\Users\pc\gta-web\tools\mh_assets"
eyes_mhclo_path = base + r"\sys\eyes\high-poly\high-poly.mhclo"
eyes_obj = HumanService.add_mhclo_asset(eyes_mhclo_path, human, asset_type="Eyes", subdiv_levels=0)
eyes_obj.name = "Nancy_Eyes"

armature = HumanService.add_builtin_rig(human, "game_engine")
armature.name = "Nancy_Rig"

mhclo = Mhclo()
mhclo.load(eyes_mhclo_path)
ClothesService.set_up_rigging(human, eyes_obj, armature, mhclo)
print("SUCCESS with ClothesService.set_up_rigging!")

deps = bpy.context.evaluated_depsgraph_get()
ev_eyes = eyes_obj.evaluated_get(deps)
ev_emesh = ev_eyes.to_mesh()
print("Evaluated Eyes Z range:", min(v.co.z for v in ev_emesh.vertices), "to", max(v.co.z for v in ev_emesh.vertices))
ev_eyes.to_mesh_clear()