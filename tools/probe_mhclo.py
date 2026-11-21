import bpy, addon_utils, os
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import HumanService, MaterialService

bpy.ops.wm.read_factory_settings(use_empty=True)
macro = {"gender":1.0,"age":0.22,"muscle":0.18,"weight":0.15,"proportions":0.5,
         "height":0.38,"cupsize":0.3,"firmness":0.6,
         "race":{"caucasian":1.0,"asian":0.0,"african":0.0}}
human = HumanService.create_human(mask_helpers=False, detailed_helpers=True,
    extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
human.name = "Nancy_Body"
print("BODY OK", len(human.data.vertices), "verts")

base = r"C:\Users\pc\gta-web\tools\mh_assets"
tests = [
  ("pants", base + r"\pants01\clothes\toigo_wool_pants\toigo_wool_pants.mhclo"),
  ("sweater", base + r"\shirts01\clothes\toigo_fisherman_sweater\toigo_fisherman_sweater.mhclo"),
  ("shoes", base + r"\shoes01\clothes\toigo_flats\toigo_flats.mhclo"),
  ("hair", base + r"\hair02\hair\elvs_that_80s_babe_hair\elvs_that_80s_babe_hair.mhclo"),
  ("brows", base + r"\eyebrows01\eyebrows\mindfront_eyebrows_02\mindfront_eyebrows_02.mhclo"),
  ("lash", base + r"\eyelashes01\eyelashes\mindfront_eyelashes_02\mindfront_eyelashes_02.mhclo"),
]
for name, path in tests:
    ok = os.path.exists(path)
    print("EXISTS", name, ok, path)
    if not ok: continue
    try:
        obj = HumanService.add_mhclo_asset(path, human, asset_type="Clothes", subdiv_levels=1)
        print("ADDED", name, obj.name if obj else None, len(obj.data.vertices) if obj else 0)
    except Exception as e:
        print("FAILED", name, type(e).__name__, e)