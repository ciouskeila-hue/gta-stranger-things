import bpy, addon_utils
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import HumanService

bpy.ops.wm.read_factory_settings(use_empty=True)
human = HumanService.create_human(scale=0.1)
armature = HumanService.add_builtin_rig(human, "game_engine")
print("Bone count:", len(armature.data.bones))
print("Bones:", [b.name for b in armature.data.bones])