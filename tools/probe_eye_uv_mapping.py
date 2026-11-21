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
eyes_path = r"C:\Users\pc\gta-web\tools\mh_assets\sys\eyes\low-poly\low-poly.mhclo"
eyes_obj = HumanService.add_mhclo_asset(eyes_path, human, asset_type="Eyes", subdiv_levels=0)

uv_layer = eyes_obj.data.uv_layers.active.data
print("Default low-poly eyes UV count:", len(uv_layer))
print("First 10 loop UVs:")
for i in range(10):
    print(f"Loop {i}: {uv_layer[i].uv}")

# Now let us see what happens if we inspect the material that MPFB generates by default:
for mat in eyes_obj.data.materials:
    print("Mat:", mat.name)
    if mat.use_nodes:
        for node in mat.node_tree.nodes:
            if node.type == 'MAPPING':
                print("Mapping node found! Scale:", node.inputs['Scale'].default_value)