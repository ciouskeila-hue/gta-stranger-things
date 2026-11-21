import bpy, addon_utils, os, math
from mathutils import Vector
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import HumanService, MaterialService

bpy.ops.wm.read_factory_settings(use_empty=True)
macro = {"gender":1.0,"age":0.22,"muscle":0.18,"weight":0.15,"proportions":0.5,
         "height":0.38,"cupsize":0.3,"firmness":0.6,
         "race":{"caucasian":1.0,"asian":0.0,"african":0.0}}
human = HumanService.create_human(mask_helpers=False, detailed_helpers=True,
    extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=macro)
human.name = "Nancy_Body"

# world bounding box
import numpy as np
co = np.empty(len(human.data.vertices)*3, dtype=np.float32)
human.data.vertices.foreach_get("co", co)
co = co.reshape(-1,3)
print("BBOX min", co.min(axis=0), "max", co.max(axis=0))
print("SCALE", tuple(human.scale), "LOC", tuple(human.location))

# head vertex count above z?
zmin, zmax = co[:,2].min(), co[:,2].max()
print("HEIGHT_M", zmax - zmin)

arm = HumanService.add_builtin_rig(human, "game_engine")
print("RIG", arm.name, len(arm.data.bones), "bones")
for b in arm.data.bones[:6]:
    print("  bone", b.name, tuple(round(v,3) for v in b.head_local))