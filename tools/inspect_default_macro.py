import bpy, addon_utils
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import TargetService
default_macro = TargetService.get_default_macro_info_dict()
print("Default macro targets info:")
for k, v in default_macro.items():
    print(f"  {k}: {v}")