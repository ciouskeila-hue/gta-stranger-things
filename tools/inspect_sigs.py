import bpy, addon_utils, inspect
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import HumanService, MaterialService

print("add_builtin_rig sig:", inspect.signature(HumanService.add_builtin_rig))
print("create_v2_skin_material sig:", inspect.signature(MaterialService.create_v2_skin_material))