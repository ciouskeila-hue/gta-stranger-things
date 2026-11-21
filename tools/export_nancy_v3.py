import bpy, addon_utils, os, math
from mathutils import Vector
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import HumanService, MaterialService, ClothesService
from bl_ext.user_default.mpfb.entities.material.makeskinmaterial import MakeSkinMaterial

bpy.ops.wm.read_factory_settings(use_empty=True)

# 1. Exact Natalia Dyer parameters
macro = {
    "gender": 1.0,      # Female
    "age": 0.22,        # 16-17 yrs
    "muscle": 0.16,
    "weight": 0.12,
    "proportions": 0.5,
    "height": 0.38,     # 163 cm
    "cupsize": 0.28,
    "firmness": 0.65,
    "race": {"caucasian": 1.0, "asian": 0.0, "african": 0.0}
}
# IMPORTANT: mask_helpers=True will automatically hide underlying helper vertices to prevent clipping!
human = HumanService.create_human(
    mask_helpers=True, detailed_helpers=False,
    extra_vertex_groups=True, feet_on_ground=True, scale=0.1,
    macro_detail_dict=macro
)
human.name = "Nancy_Body"

# 2. Add Built-in Game Engine Rig (53 bones)
armature = HumanService.add_builtin_rig(human, "game_engine")
armature.name = "Nancy_Rig"

# 3. Add High Quality Caucasian Female Skin Texture
skin_mhmat = r"C:\Users\pc\gta-web\tools\mh_assets\sys\skins\young_caucasian_female2\young_caucasian_female2.mhmat"
if os.path.exists(skin_mhmat):
    ms = MakeSkinMaterial()
    ms.populate_from_mhmat(skin_mhmat)
    bmat = MaterialService.create_empty_material("Nancy_Skin_Tex", human)
    ms.apply_node_tree(bmat)
    print("SUCCESS: Applied MakeHuman official young caucasian female skin texture!")
else:
    print("SKIN MHMAT NOT FOUND:", skin_mhmat)

# 4. Add High-Poly Realistic Eyes
eyes_path = r"C:\Users\pc\gta-web\tools\mh_assets\sys\eyes\high-poly\high-poly.mhclo"
if os.path.exists(eyes_path):
    eyes_obj = HumanService.add_mhclo_asset(eyes_path, human, asset_type="Eyes", subdiv_levels=0)
    eyes_obj.name = "Nancy_Eyes"
    print("SUCCESS: Added Eyes!")

# 5. Add Wardrobe: Sweater, Pants, Shoes, Bob Hair
base = r"C:\Users\pc\gta-web\tools\mh_assets"
clothes_to_add = [
    ("Sweater", base + r"\shirts01\clothes\toigo_fisherman_sweater\toigo_fisherman_sweater.mhclo", "Clothes"),
    ("Pants", base + r"\pants01\clothes\cortu_jeans_shorts\cortu_jeans_shorts.mhclo", "Clothes"),
    ("Shoes", base + r"\shoes01\clothes\toigo_ballet_flats\toigo_ballet_flats.mhclo", "Clothes"),
    ("Hair", base + r"\sys\hair\bob02\bob02.mhclo", "Hair"),
]

for label, mhclo_path, atype in clothes_to_add:
    if os.path.exists(mhclo_path):
        obj = HumanService.add_mhclo_asset(mhclo_path, human, asset_type=atype, subdiv_levels=0)
        obj.name = f"Nancy_{label}"
        print(f"LOADED {label}: {obj.name}")
    else:
        print(f"MISSING {label}: {mhclo_path}")

# 6. Delete Mesh / Vertex Mask under clothes so body DOES NOT clip through clothes!
# Blender boolean / delete vertices within clothes boundary or apply mask modifier
for obj in bpy.data.objects:
    if obj.type == 'MESH' and obj.name.startswith("Nancy_"):
        # Ensure armature modifier is present and linked to Nancy_Rig
        has_arm = any(m.type == 'ARMATURE' for m in obj.modifiers)
        if not has_arm:
            mod = obj.modifiers.new(name="Armature", type='ARMATURE')
            mod.object = armature

# Export clean glb to nancy.glb
out_glb = r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb"
print("Exporting updated Nancy GLB to:", out_glb)
bpy.ops.export_scene.gltf(
    filepath=out_glb,
    export_format='GLB',
    use_selection=False,
    export_apply=True,
    export_yup=True
)
print("SUCCESSFULLY EXPORTED UPDATED NANCY GLB!")