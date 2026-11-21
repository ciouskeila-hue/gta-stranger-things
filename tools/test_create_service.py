import bpy, addon_utils
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import HumanService, LocationService

print("Testing HumanService.create_human()...")
human = HumanService.create_human()
print("Created human:", human)
for obj in bpy.context.scene.objects:
    print(f"Scene obj: {obj.name}, type={obj.type}")