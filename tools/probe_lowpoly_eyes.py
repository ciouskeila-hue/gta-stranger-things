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

# Load low-poly eyes
eyes_path = r"C:\Users\pc\gta-web\tools\mh_assets\sys\eyes\low-poly\low-poly.mhclo"
eyes_obj = HumanService.add_mhclo_asset(eyes_path, human, asset_type="Eyes", subdiv_levels=0)
print("Low poly eyes loaded! Verts:", len(eyes_obj.data.vertices))
print("Materials:", [m.name for m in eyes_obj.data.materials])
for m in eyes_obj.data.materials:
    print("Mat nodes:", [n.type for n in m.node_tree.nodes] if m.use_nodes else "no nodes")
    for n in m.node_tree.nodes:
        if n.type == 'TEX_IMAGE' and n.image:
            print("Tex image:", n.image.filepath)