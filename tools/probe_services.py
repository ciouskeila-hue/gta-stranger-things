import bpy, addon_utils, os
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import HumanService, RigService, ClothesService

print("RigService methods:", [m for m in dir(RigService) if not m.startswith("_")])
print("ClothesService methods:", [m for m in dir(ClothesService) if not m.startswith("_")])