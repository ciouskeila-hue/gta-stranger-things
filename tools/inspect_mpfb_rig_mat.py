import bpy, addon_utils
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import HumanService, RigService, MaterialService

print("RigService methods:", [m for m in dir(RigService) if not m.startswith("_")])
print("MaterialService methods:", [m for m in dir(MaterialService) if not m.startswith("_")])

# Test builtin rigs
print("Rig names in RigService:", RigService.get_rig_names() if hasattr(RigService, "get_rig_names") else "no get_rig_names")