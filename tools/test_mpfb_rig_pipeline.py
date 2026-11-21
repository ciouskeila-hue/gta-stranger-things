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

print("Created human object:", human.name)
print("Testing add_builtin_rig('game_engine')...")
try:
    armature = HumanService.add_builtin_rig("game_engine", human)
    print("Armature created:", armature.name)
except Exception as e:
    print("Rig creation error:", e)

print("Testing skin material creation...")
try:
    mat = MaterialService.create_v2_skin_material(human)
    print("Skin material created:", mat.name)
except Exception as e:
    print("Skin material error:", e)