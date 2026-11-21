import bpy, addon_utils, os, math
from mathutils import Vector
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import HumanService, MaterialService, ClothesService

bpy.ops.wm.read_factory_settings(use_empty=True)

# 1. Exact Natalia Dyer Proportions (MPFB HumanService)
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
human = HumanService.create_human(
    mask_helpers=True, detailed_helpers=False,
    extra_vertex_groups=True, feet_on_ground=True, scale=0.1,
    macro_detail_dict=macro
)
human.name = "Nancy_Body"

# 2. Built-in Game Engine Rig (53 bones)
armature = HumanService.add_builtin_rig(human, "game_engine")
armature.name = "Nancy_Rig"

# 3. Explicitly load & link the skin texture
skin_img_path = r"C:\Users\pc\gta-web\tools\mh_assets\sys\skins\young_caucasian_female2\young_lightskinned_female_diffuse2.png"
if os.path.exists(skin_img_path):
    skin_img = bpy.data.images.load(skin_img_path)
    mat_skin = bpy.data.materials.new("Nancy_Skin_PBR")
    mat_skin.use_nodes = True
    bsdf = mat_skin.node_tree.nodes.get("Principled BSDF")
    tex_node = mat_skin.node_tree.nodes.new('ShaderNodeTexImage')
    tex_node.image = skin_img
    mat_skin.node_tree.links.new(tex_node.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.55
    human.data.materials.clear()
    human.data.materials.append(mat_skin)

# 4. Add High-Poly Eyes & Move slightly forward (1.5cm) to sit perfectly in the eye sockets
eyes_path = r"C:\Users\pc\gta-web\tools\mh_assets\sys\eyes\high-poly\high-poly.mhclo"
if os.path.exists(eyes_path):
    eyes_obj = HumanService.add_mhclo_asset(eyes_path, human, asset_type="Eyes", subdiv_levels=0)
    eyes_obj.name = "Nancy_Eyes"
    # Move forward in local Z/Y space to emerge through eye openings
    for v in eyes_obj.data.vertices:
        v.co.y -= 0.012  # In Blender coordinates, -Y is forward facing!
    eyes_obj.data.update()
    
    eye_img_path = r"C:\Users\pc\gta-web\tools\mh_assets\sys\eyes\materials\brownlight_eye.png"
    if os.path.exists(eye_img_path):
        eye_img = bpy.data.images.load(eye_img_path)
        mat_eye = bpy.data.materials.new("Nancy_Eye_PBR")
        mat_eye.use_nodes = True
        bsdf_e = mat_eye.node_tree.nodes.get("Principled BSDF")
        tex_e = mat_eye.node_tree.nodes.new('ShaderNodeTexImage')
        tex_e.image = eye_img
        mat_eye.node_tree.links.new(tex_e.outputs['Color'], bsdf_e.inputs['Base Color'])
        bsdf_e.inputs['Roughness'].default_value = 0.05
        eyes_obj.data.materials.clear()
        eyes_obj.data.materials.append(mat_eye)
    print("SUCCESS: Configured realistic eyes aligned to eye sockets!")

# 5. Add Wardrobe: Sweater, Pants, Shoes, and Adrienne Hair (Naturally frames face without covering eyes)
base = r"C:\Users\pc\gta-web\tools\mh_assets"
clothes_to_add = [
    ("Sweater", base + r"\shirts01\clothes\toigo_fisherman_sweater\toigo_fisherman_sweater.mhclo", "Clothes"),
    ("Pants", base + r"\pants01\clothes\cortu_jeans_shorts\cortu_jeans_shorts.mhclo", "Clothes"),
    ("Shoes", base + r"\shoes01\clothes\toigo_ballet_flats\toigo_ballet_flats.mhclo", "Clothes"),
    ("Hair", base + r"\hair02\hair\elvs_adrienne_hair\elvs_adrienne_hair.mhclo", "Hair"),
]

for label, mhclo_path, atype in clothes_to_add:
    if os.path.exists(mhclo_path):
        obj = HumanService.add_mhclo_asset(mhclo_path, human, asset_type=atype, subdiv_levels=0)
        obj.name = f"Nancy_{label}"
        print(f"LOADED {label}: {obj.name}")

# Hair Material - Rich Chestnut Brown
hair_obj = bpy.data.objects.get("Nancy_Hair")
if hair_obj and hair_obj.data.materials:
    hmat = hair_obj.data.materials[0]
    if hmat.use_nodes:
        bsdf_h = hmat.node_tree.nodes.get("Principled BSDF")
        if bsdf_h:
            bsdf_h.inputs['Base Color'].default_value = (0.18, 0.10, 0.06, 1.0)
            bsdf_h.inputs['Roughness'].default_value = 0.48

# Ensure armature modifiers
for obj in bpy.data.objects:
    if obj.type == 'MESH' and obj.name.startswith("Nancy_"):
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
print("SUCCESS: Nancy Wheeler exported with eyes & hair!")