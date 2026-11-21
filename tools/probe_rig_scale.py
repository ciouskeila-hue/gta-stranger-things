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

# Default human height without rig
print("Human Z range:", min(v.co.z for v in human.data.vertices), "to", max(v.co.z for v in human.data.vertices))

armature = HumanService.add_builtin_rig(human, "game_engine")
print("After rig, human Z range:", min(v.co.z for v in human.data.vertices), "to", max(v.co.z for v in human.data.vertices))

# Check modifiers on human
print("Human modifiers:", [(m.name, m.type) for m in human.modifiers])

# Evaluate depsgraph with armature
depsgraph = bpy.context.evaluated_depsgraph_get()
eval_human = human.evaluated_get(depsgraph)
eval_mesh = eval_human.to_mesh()
print("Evaluated human Z range:", min(v.co.z for v in eval_mesh.vertices), "to", max(v.co.z for v in eval_mesh.vertices))
eval_human.to_mesh_clear()