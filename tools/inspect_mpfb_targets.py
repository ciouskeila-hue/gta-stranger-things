import bpy, addon_utils
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import HumanService, TargetService
print("TargetService methods:", [m for m in dir(TargetService) if not m.startswith("_")])
import inspect
print("create_human signature:", inspect.signature(HumanService.create_human))
# Check targets list
try:
    targets = TargetService.get_all_targets()
    print("Total targets available in MPFB:", len(targets))
    # print sample targets
    print("Sample targets:", list(targets.keys())[:15] if isinstance(targets, dict) else targets[:15])
except Exception as e:
    print("get_all_targets error:", e)