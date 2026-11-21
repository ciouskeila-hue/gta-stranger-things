import bpy, addon_utils, bmesh, os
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
print("HUMAN VERTEX GROUPS:", [vg.name for vg in human.vertex_groups])

base = r"C:\Users\pc\gta-web\tools\mh_assets"
eyes_path = base + r"\sys\eyes\high-poly\high-poly.mhclo"
eyes_obj = HumanService.add_mhclo_asset(eyes_path, human, asset_type="Eyes", subdiv_levels=0, set_up_rigging=False)
bm_e = bmesh.new()
bm_e.from_mesh(eyes_obj.data)
zs = [v.co.z for v in bm_e.verts]
ys = [v.co.y for v in bm_e.verts]
xs = [v.co.x for v in bm_e.verts]
print(f"RAW EYES: X: {min(xs):.4f} .. {max(xs):.4f}, Y: {min(ys):.4f} .. {max(ys):.4f}, Z: {min(zs):.4f} .. {max(zs):.4f}")

# Check eyes with set_up_rigging=True
bpy.data.objects.remove(eyes_obj)
armature = HumanService.add_builtin_rig(human, "game_engine")
eyes_rigged = HumanService.add_mhclo_asset(eyes_path, human, asset_type="Eyes", subdiv_levels=0, set_up_rigging=True)
bm_er = bmesh.new()
bm_er.from_mesh(eyes_rigged.data)
zs_r = [v.co.z for v in bm_er.verts]
ys_r = [v.co.y for v in bm_er.verts]
xs_r = [v.co.x for v in bm_er.verts]
print(f"RIGGED EYES: X: {min(xs_r):.4f} .. {max(xs_r):.4f}, Y: {min(ys_r):.4f} .. {max(ys_r):.4f}, Z: {min(zs_r):.4f} .. {max(zs_r):.4f}")
print(f"EYES MATRIX WORLD:", eyes_rigged.matrix_world)
print(f"HUMAN MATRIX WORLD:", human.matrix_world)
print(f"ARMATURE MATRIX WORLD:", armature.matrix_world)
