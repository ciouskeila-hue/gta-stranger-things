import bpy, addon_utils, os, math
from mathutils import Vector
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import HumanService, MaterialService, ClothesService

bpy.ops.wm.read_factory_settings(use_empty=True)

# 1. Authentic Natalia Dyer Proportions via MPFB HumanService
macro = {
    "gender": 1.0,      # Female
    "age": 0.22,        # 16-17 years old high school junior
    "muscle": 0.16,     # Slender, petite build
    "weight": 0.12,     # Slim frame
    "proportions": 0.5, # Ideal proportions
    "height": 0.38,     # 163 cm (5'4")
    "cupsize": 0.28,    # Small bust
    "firmness": 0.65,
    "race": {"caucasian": 1.0, "asian": 0.0, "african": 0.0}
}
human = HumanService.create_human(
    mask_helpers=False, detailed_helpers=True,
    extra_vertex_groups=True, feet_on_ground=True, scale=0.1,
    macro_detail_dict=macro
)
human.name = "Nancy_Body"

# 2. Add Built-in Game Engine Rig (53 bones)
armature = HumanService.add_builtin_rig(human, "game_engine")
armature.name = "Nancy_Rig"

# 3. Add MPFB Assets: Sweater, Jeans Shorts, Ballet Flats, 80s Bob Hair, Eyebrows, Eyelashes
base = r"C:\Users\pc\gta-web\tools\mh_assets"
assets_to_add = [
    ("Sweater", base + r"\shirts01\clothes\toigo_fisherman_sweater\toigo_fisherman_sweater.mhclo", "Clothes"),
    ("Pants", base + r"\pants01\clothes\cortu_jeans_shorts\cortu_jeans_shorts.mhclo", "Clothes"),
    ("Shoes", base + r"\shoes01\clothes\toigo_ballet_flats\toigo_ballet_flats.mhclo", "Clothes"),
    ("Hair", base + r"\hair02\hair\elvs_that_80s_babe_hair\elvs_that_80s_babe_hair.mhclo", "Hair"),
    ("Eyebrows", base + r"\eyebrows01\eyebrows\mindfront_eyebrows_02\mindfront_eyebrows_02.mhclo", "Eyebrows"),
    ("Eyelashes", base + r"\eyelashes01\eyelashes\mindfront_eyelashes_02\mindfront_eyelashes_02.mhclo", "Eyelashes"),
]

added_objects = []
for label, mhclo_path, atype in assets_to_add:
    if os.path.exists(mhclo_path):
        obj = HumanService.add_mhclo_asset(mhclo_path, human, asset_type=atype, subdiv_levels=0)
        obj.name = f"Nancy_{label}"
        added_objects.append(obj)
        print(f"LOADED {label}: {obj.name} ({len(obj.data.vertices)} verts)")
    else:
        print(f"MISSING {label}: {mhclo_path}")

# 4. Bind all asset meshes to the armature so they deform perfectly with Nancy's skeleton
for obj in added_objects:
    # Ensure armature modifier is present and points to Nancy_Rig
    has_arm_mod = False
    for m in obj.modifiers:
        if m.type == 'ARMATURE':
            m.object = armature
            has_arm_mod = True
            break
    if not has_arm_mod:
        mod = obj.modifiers.new(name="Armature", type='ARMATURE')
        mod.object = armature

    # Transfer bone weights from human body if missing vertex groups
    if len(obj.vertex_groups) == 0:
        obj.select_set(True)
        human.select_set(True)
        bpy.context.view_layer.objects.active = human
        bpy.ops.object.data_transfer(
            use_reverse_transfer=False,
            data_type='VGROUP_WEIGHTS',
            vert_mapping='POLYINTERP_NEAREST',
            layers_select_src='ALL',
            layers_select_dst='NAME'
        )
        obj.select_set(False)

# 5. Fine-tune materials for Nancy Wheeler aesthetic
# Hair: Natural chestnut brown (Natalia Dyer hair color)
hair_obj = bpy.data.objects.get("Nancy_Hair")
if hair_obj and hair_obj.data.materials:
    mat = hair_obj.data.materials[0]
    mat.use_nodes = True
    for node in mat.node_tree.nodes:
        if node.type == 'BSDF_PRINCIPLED':
            node.inputs['Base Color'].default_value = (0.18, 0.10, 0.06, 1.0)
            node.inputs['Roughness'].default_value = 0.52

# Sweater: Soft dusty rose / maroon heather knit
sweater_obj = bpy.data.objects.get("Nancy_Sweater")
if sweater_obj and sweater_obj.data.materials:
    mat = sweater_obj.data.materials[0]
    mat.use_nodes = True
    for node in mat.node_tree.nodes:
        if node.type == 'BSDF_PRINCIPLED':
            node.inputs['Base Color'].default_value = (0.58, 0.32, 0.35, 1.0)
            node.inputs['Roughness'].default_value = 0.82

# Export directly to godot project assets/people/nancy.glb
out_glb = r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb"
print("Exporting Nancy GLB to:", out_glb)
bpy.ops.export_scene.gltf(
    filepath=out_glb,
    export_format='GLB',
    use_selection=False,
    export_apply=True,
    export_yup=True
)
print("SUCCESS: Nancy GLB successfully exported!")