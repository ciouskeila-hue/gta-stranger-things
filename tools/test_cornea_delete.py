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

# Load high-poly eyes
eyes_path = r"C:\Users\pc\gta-web\tools\mh_assets\sys\eyes\high-poly\high-poly.mhclo"
eyes_obj = HumanService.add_mhclo_asset(eyes_path, human, asset_type="Eyes", subdiv_levels=0)

import bmesh
bm = bmesh.new()
bm.from_mesh(eyes_obj.data)
uv_lay = bm.loops.layers.uv.active

# Check faces in cornea shell (all loop UVs in top-right quadrant u > 0.85, v > 0.85)
cornea_faces = []
sclera_faces = []
for f in bm.faces:
    is_cornea = any(loop[uv_lay].uv.x > 0.85 and loop[uv_lay].uv.y > 0.85 for loop in f.loops)
    if is_cornea:
        cornea_faces.append(f)
    else:
        sclera_faces.append(f)

print(f"Total faces: {len(bm.faces)}, Cornea shell faces: {len(cornea_faces)}, Sclera/Iris faces: {len(sclera_faces)}")

# Delete cornea shell faces
bmesh.ops.delete(bm, geom=cornea_faces, context='FACES_ONLY')
# Clean orphan vertices
orphan_verts = [v for v in bm.verts if not v.link_faces]
print(f"Deleting {len(orphan_verts)} orphan vertices from cornea shell...")
bmesh.ops.delete(bm, geom=orphan_verts, context='VERTS')

bm.to_mesh(eyes_obj.data)
bm.free()
eyes_obj.data.update()
print(f"Cleaned eyes remaining vertices: {len(eyes_obj.data.vertices)}")