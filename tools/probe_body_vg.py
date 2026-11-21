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

# Print vertex group names and verify what "body" contains
for vg in human.vertex_groups:
    print("VG:", vg.name)

body_vg = human.vertex_groups.get("body")
head_verts_in_body = 0
head_verts_total = 0
for v in human.data.vertices:
    if v.co.z > 1.1:
        head_verts_total += 1
        for g in v.groups:
            if g.group == body_vg.index and g.weight > 0.5:
                head_verts_in_body += 1
print(f"Head verts (Z>1.1): total={head_verts_total}, in 'body' VG={head_verts_in_body}")

# Check what the mask modifier does
mask_mod = next((m for m in human.modifiers if m.type == 'MASK'), None)
if mask_mod:
    print(f"Mask mod: vg={mask_mod.vertex_group}, invert={mask_mod.invert_vertex_group}")