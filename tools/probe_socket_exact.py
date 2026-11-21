import bpy, addon_utils, os
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import HumanService

bpy.ops.wm.read_factory_settings(use_empty=True)

macro = {
    "gender": 1.0, "age": 0.22, "muscle": 0.16, "weight": 0.12,
    "proportions": 0.5, "height": 0.38, "cupsize": 0.28, "firmness": 0.65,
    "race": {"caucasian": 1.0, "asian": 0.0, "african": 0.0}
}
human = HumanService.create_human(
    mask_helpers=True, detailed_helpers=False,
    extra_vertex_groups=True, feet_on_ground=True, scale=0.1,
    macro_detail_dict=macro
)
human.name = "Nancy_Body"

# Find actual eye socket center on human mesh (Z and Y)
# In Blender, face front is -Y, up is +Z
socket_verts = [v.co for v in human.data.vertices if v.co.z > 1.45 and v.co.z < 1.60 and abs(v.co.x) > 0.015 and abs(v.co.x) < 0.045]
if socket_verts:
    min_z = min(v.z for v in socket_verts); max_z = max(v.z for v in socket_verts)
    min_y = min(v.y for v in socket_verts); max_y = max(v.y for v in socket_verts)
    print(f"Socket verts count: {len(socket_verts)}")
    print(f"Socket Z range: {min_z:.4f} to {max_z:.4f} (center = {(min_z+max_z)/2:.4f})")
    print(f"Socket Y range: {min_y:.4f} to {max_y:.4f} (center = {(min_y+max_y)/2:.4f})")