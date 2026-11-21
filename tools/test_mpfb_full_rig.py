import bpy, addon_utils
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import HumanService, MaterialService

bpy.ops.wm.read_factory_settings(use_empty=True)

macro_dict = {
    "gender": 1.0,
    "age": 0.22,
    "muscle": 0.18,
    "weight": 0.15,
    "proportions": 0.5,
    "height": 0.38,
    "cupsize": 0.3,
    "firmness": 0.6,
    "race": {"caucasian": 1.0, "asian": 0.0, "african": 0.0}
}

human = HumanService.create_human(
    mask_helpers=False,
    detailed_helpers=True,
    extra_vertex_groups=True,
    feet_on_ground=True,
    scale=0.1,
    macro_detail_dict=macro_dict
)

print("Created human:", human.name)
armature = HumanService.add_builtin_rig(human, "game_engine")
print("Rig created:", armature.name, "bones:", len(armature.data.bones))

skin_mat = MaterialService.create_v2_skin_material("Nancy_Skin_V2", blender_object=human)
print("Skin material created:", skin_mat.name)