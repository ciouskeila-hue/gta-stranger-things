import bpy, addon_utils
addon_utils.enable("bl_ext.user_default.mpfb")
# Find exact operator name containing "create" or "human"
ops = [op for op in dir(bpy.ops.mpfb) if not op.startswith("_")]
print("All ops matching human/new/create:")
for op in ops:
    if any(k in op.lower() for k in ["human", "new", "mesh", "base", "char"]):
        print(" ", op)
from bl_ext.user_default.mpfb.services import HumanService
print("HumanService methods:", [m for m in dir(HumanService) if not m.startswith("_")])