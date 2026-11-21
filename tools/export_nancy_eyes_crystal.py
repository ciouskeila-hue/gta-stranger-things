import bpy, addon_utils, os
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import HumanService

bpy.ops.wm.read_factory_settings(use_empty=True)

# 1. Exact Natalia Dyer Proportions (Stranger Things S1 Nancy Wheeler)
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

# 2. Add Built-in Game Engine Rig (53 bones)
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

# 4. Attach High-Poly Eyes & DELETE the black cornea outer shells (Components 0 and 2)!
base = r"C:\Users\pc\gta-web\tools\mh_assets"
eyes_path = base + r"\sys\eyes\high-poly\high-poly.mhclo"
if os.path.exists(eyes_path):
    eyes_obj = HumanService.add_mhclo_asset(eyes_path, human, asset_type="Eyes", subdiv_levels=0, set_up_rigging=True)
    eyes_obj.name = "Nancy_Eyes"
    
    # Identify connected components in BMesh
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(eyes_obj.data)
    uv_lay = bm.loops.layers.uv.active
    
    visited_verts = set()
    components = []
    for v in bm.verts:
        if v in visited_verts:
            continue
        comp = []
        queue = [v]
        visited_verts.add(v)
        while queue:
            curr = queue.pop(0)
            comp.append(curr)
            for edge in curr.link_edges:
                other = edge.other_vert(curr)
                if other not in visited_verts:
                    visited_verts.add(other)
                    queue.append(other)
        components.append(comp)
        
    verts_to_delete = []
    for comp in components:
        comp_uvs = []
        for v in comp:
            for loop in v.link_loops:
                comp_uvs.append(loop[uv_lay].uv)
        avg_u = sum(uv.x for uv in comp_uvs) / len(comp_uvs) if comp_uvs else 0
        avg_v = sum(uv.y for uv in comp_uvs) / len(comp_uvs) if comp_uvs else 0
        # Cornea shells have avg UV around (0.935, 0.067)
        if avg_u > 0.85:
            print(f"Deleting cornea shell with {len(comp)} vertices, avg UV=({avg_u:.3f}, {avg_v:.3f})")
            verts_to_delete.extend(comp)
            
    bmesh.ops.delete(bm, geom=verts_to_delete, context='VERTS')
    bm.to_mesh(eyes_obj.data)
    bm.free()
    eyes_obj.data.update()
    print(f"Cleaned eyes remaining vertices (Sclera + Iris): {len(eyes_obj.data.vertices)}")
    
    # Nudge forward slightly along -Y by 0.008m to fit flush with eyelids
    for v in eyes_obj.data.vertices:
        v.co.y -= 0.008
    eyes_obj.data.update()
    
    eye_img_path = base + r"\sys\eyes\materials\brownlight_eye.png"
    if not os.path.exists(eye_img_path):
        eye_img_path = base + r"\sys\eyes\materials\brown_eye.png"
    eye_img = bpy.data.images.load(eye_img_path)
    mat_eye = bpy.data.materials.new("Nancy_Eye_PBR")
    mat_eye.use_nodes = True
    bsdf_e = mat_eye.node_tree.nodes.get("Principled BSDF")
    tex_e = mat_eye.node_tree.nodes.new('ShaderNodeTexImage')
    tex_e.image = eye_img
    mat_eye.node_tree.links.new(tex_e.outputs['Color'], bsdf_e.inputs['Base Color'])
    bsdf_e.inputs['Roughness'].default_value = 0.06
    eyes_obj.data.materials.clear()
    eyes_obj.data.materials.append(mat_eye)
    print("SUCCESS: Configured crystal clear hazel eyes with irises and whites!")

# 5. Attach Wardrobe & Adrienne Parted Hair
clothes_to_add = [
    ("Sweater", base + r"\shirts01\clothes\toigo_fisherman_sweater\toigo_fisherman_sweater.mhclo", "Clothes", (0.78, 0.40, 0.44, 1.0)),
    ("Pants", base + r"\pants01\clothes\cortu_jeans_shorts\cortu_jeans_shorts.mhclo", "Clothes", (0.22, 0.32, 0.52, 1.0)),
    ("Shoes", base + r"\shoes01\clothes\toigo_ballet_flats\toigo_ballet_flats.mhclo", "Clothes", (0.12, 0.10, 0.10, 1.0)),
    ("Hair", base + r"\hair02\hair\elvs_adrienne_hair\elvs_adrienne_hair.mhclo", "Hair", (0.22, 0.12, 0.07, 1.0)),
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
        print(f"LOADED {label}: {obj.name}")

# 6. Delete Helper vertices from human mesh so eye sockets are open!
body_vg = human.vertex_groups.get("body")
if body_vg:
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(human.data)
    dlayer = bm.verts.layers.deform.active
    verts_to_remove = []
    for v in bm.verts:
        dvert = v[dlayer] if dlayer else {}
        is_body = (body_vg.index in dvert and dvert[body_vg.index] > 0.5)
        if not is_body:
            verts_to_remove.append(v)
    bmesh.ops.delete(bm, geom=verts_to_remove, context='VERTS')
    bm.to_mesh(human.data)
    bm.free()
    human.data.update()
    print("SUCCESS: Deleted helper vertices! Open eye sockets ready.")

for m in list(human.modifiers):
    if m.type == 'MASK':
        human.modifiers.remove(m)

out_glb = r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb"
print("Exporting updated Nancy GLB to:", out_glb)
bpy.ops.export_scene.gltf(
    filepath=out_glb,
    export_format='GLB',
    use_selection=False,
    export_apply=False,
    export_yup=True
)
print("SUCCESS: Nancy Wheeler exported with authentic iris and eye whites!")