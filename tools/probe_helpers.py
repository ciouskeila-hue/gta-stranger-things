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
hg = human.vertex_groups.get("HelperGeometry")
in_hg = 0
for v in human.data.vertices:
    for g in v.groups:
        if g.group == hg.index and g.weight > 0.5:
            in_hg += 1
print(f"Total verts: {len(human.data.vertices)}, in HelperGeometry: {in_hg}")

# Check modifiers on human
print("Modifiers:", [(m.name, m.type) for m in human.modifiers])
for m in human.modifiers:
    if m.type == 'MASK':
        print(f"Mask modifier: vertex_group={m.vertex_group}, invert={m.invert_vertex_group}")