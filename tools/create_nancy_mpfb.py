import bpy, addon_utils
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import HumanService, TargetService, RigService

bpy.ops.wm.read_factory_settings(use_empty=True)

# Macro parameters specifically configured for Nancy Wheeler (Natalia Dyer):
# - gender: 1.0 (female)
# - age: 0.22 (teenage / 16-17 in Season 1)
# - muscle: 0.18 (slender, lean build)
# - weight: 0.15 (very slim, light build)
# - proportions: 0.5 (realistic human proportions)
# - height: 0.38 (Natalia Dyer is ~163 cm / 5 ft 4 in)
# - race: caucasian 1.0
macro_dict = {
    "gender": 1.0,
    "age": 0.22,
    "muscle": 0.18,
    "weight": 0.15,
    "proportions": 0.5,
    "height": 0.38,
    "cupsize": 0.3,
    "firmness": 0.6,
    "race": {"caucasian": 1.0, "asian": 0.0, "african": 0.0}
}

print("Creating base human with MPFB HumanService...")
human = HumanService.create_human(
    mask_helpers=False,
    detailed_helpers=True,
    extra_vertex_groups=True,
    feet_on_ground=True,
    scale=0.1,
    macro_detail_dict=macro_dict
)

print(f"Created human: {human.name}, verts={len(human.data.vertices)}, bounds Z={min(v.co.z for v in human.data.vertices):.2f} to {max(v.co.z for v in human.data.vertices):.2f}")