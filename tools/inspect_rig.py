import addon_utils
addon_utils.enable("bl_ext.user_default.mpfb")
import inspect
from bl_ext.user_default.mpfb.services import HumanService

print(inspect.getsource(HumanService.add_builtin_rig))
