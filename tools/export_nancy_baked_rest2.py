import bpy, addon_utils, os
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import HumanService

bpy.ops.wm.read_factory_settings(use_empty=True)

# 1. Exact Natalia Dyer Proportions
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

# 2. Add Built-in Game Engine Rig
armature = HumanService.add_builtin_rig(human, "game_engine")
armature.name = "Nancy_Rig"

# 3. Explicitly load & link the photorealistic skin texture
skin_img_path = r"C:\Users\pc\gta-web\tools\mh_assets\sys\skins\young_caucasian_female2\young_lightskinned_female_diffuse2.png"
if os.path.exists(skin_img_path):
    skin_img = bpy.data.images.load(skin_img_path)
    mat_skin = bpy.data.materials.new("Nancy_Skin_PBR")
    mat_skin.use_nodes = True
    bsdf = mat_skin.node_tree.nodes.get("Principled BSDF")
    tex_node = mat_skin.node_tree.nodes.new('ShaderNodeTexImage')
    tex_node.image = skin_img
    mat_skin.node_tree.links.new(tex_node.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.52
    human.data.materials.clear()
    human.data.materials.append(mat_skin)

# 4. Attach High-Poly Eyes with set_up_rigging=True
base = r"C:\Users\pc\gta-web\tools\mh_assets"
eyes_path = base + r"\sys\eyes\high-poly\high-poly.mhclo"
if os.path.exists(eyes_path):
    eyes_obj = HumanService.add_mhclo_asset(eyes_path, human, asset_type="Eyes", subdiv_levels=0, set_up_rigging=True)
    eyes_obj.name = "Nancy_Eyes"
    
    # Nudge vertices slightly forward along Y (-0.012m)
    for v in eyes_obj.data.vertices:
        v.co.y -= 0.012
    eyes_obj.data.update()
    
    eye_img_path = base + r"\sys\eyes\materials\bluegreen_eye.png"
    if not os.path.exists(eye_img_path):
        eye_img_path = base + r"\sys\eyes\materials\brownlight_eye.png"
    eye_img = bpy.data.images.load(eye_img_path)
    mat_eye = bpy.data.materials.new("Nancy_Eye_PBR")
    mat_eye.use_nodes = True
    bsdf_e = mat_eye.node_tree.nodes.get("Principled BSDF")
    tex_e = mat_eye.node_tree.nodes.new('ShaderNodeTexImage')
    tex_e.image = eye_img
    mat_eye.node_tree.links.new(tex_e.outputs['Color'], bsdf_e.inputs['Base Color'])
    bsdf_e.inputs['Roughness'].default_value = 0.04
    eyes_obj.data.materials.clear()
    eyes_obj.data.materials.append(mat_eye)

# 5. Attach Wardrobe & Hair with set_up_rigging=True
clothes_to_add = [
    ("Sweater", base + r"\shirts01\clothes\toigo_fisherman_sweater\toigo_fisherman_sweater.mhclo", "Clothes", (0.78, 0.40, 0.44, 1.0)),
    ("Pants", base + r"\pants01\clothes\cortu_jeans_shorts\cortu_jeans_shorts.mhclo", "Clothes", (0.22, 0.32, 0.52, 1.0)),
    ("Shoes", base + r"\shoes01\clothes\toigo_ballet_flats\toigo_ballet_flats.mhclo", "Clothes", (0.12, 0.10, 0.10, 1.0)),
    ("Hair", base + r"\sys\hair\bob02\bob02.mhclo", "Hair", (0.20, 0.11, 0.06, 1.0)),
]

for label, mhclo_path, atype, base_color in clothes_to_add:
    if os.path.exists(mhclo_path):
        obj = HumanService.add_mhclo_asset(mhclo_path, human, asset_type=atype, subdiv_levels=0, set_up_rigging=True)
        obj.name = f"Nancy_{label}"
        mat = bpy.data.materials.new(f"Nancy_{label}_Mat")
        mat.use_nodes = True
        bs = mat.node_tree.nodes.get("Principled BSDF")
        if bs:
            bs.inputs['Base Color'].default_value = base_color
            bs.inputs['Roughness'].default_value = 0.65 if label != "Hair" else 0.42
        obj.data.materials.clear()
        obj.data.materials.append(mat)

# 6. Remove shape keys and bake armature modifier to freeze rest pose!
for obj in list(bpy.data.objects):
    if obj.type == 'MESH' and obj.name.startswith("Nancy_"):
        bpy.context.view_layer.objects.active = obj
        # Remove all shape keys
        if obj.data.shape_keys:
            bpy.ops.object.shape_key_clear()
            for key_block in list(obj.data.shape_keys.key_blocks):
                obj.shape_key_remove(key_block)
        # Apply armature modifier
        for m in list(obj.modifiers):
            if m.type == 'ARMATURE':
                try:
                    bpy.ops.object.modifier_apply(modifier=m.name)
                except Exception as e:
                    print(f"Warn apply {obj.name}: {e}")
                # Re-add armature modifier bound to Nancy_Rig
                new_m = obj.modifiers.new(name="Armature", type='ARMATURE')
                new_m.object = armature

out_glb = r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb"
print("Exporting updated Nancy GLB to:", out_glb)
bpy.ops.export_scene.gltf(
    filepath=out_glb,
    export_format='GLB',
    use_selection=False,
    export_apply=True,
    export_yup=True
)
print("SUCCESS: Nancy Wheeler exported with baked rest pose and armature modifier!")