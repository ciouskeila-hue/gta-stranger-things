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

# Let's inspect bone head location in armature
bpy.context.view_layer.update()
head_bone = armature.data.bones.get("head")
print("Blender bone 'head' head:", head_bone.head_local, " tail:", head_bone.tail_local)
pelvis_bone = armature.data.bones.get("pelvis")
print("Blender bone 'pelvis' head:", pelvis_bone.head_local)
root_bone = armature.data.bones.get("Root")
print("Blender bone 'Root' head:", root_bone.head_local)