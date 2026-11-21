import bpy, addon_utils, bmesh, math, os
addon_utils.enable("bl_ext.user_default.mpfb")
from bl_ext.user_default.mpfb.services import HumanService, MaterialService

bpy.ops.wm.read_factory_settings(use_empty=True)

# 1. Macro configuration matching Natalia Dyer (Nancy Wheeler)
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

# Create base human with MPFB HumanService
human = HumanService.create_human(
    mask_helpers=False,
    detailed_helpers=True,
    extra_vertex_groups=True,
    feet_on_ground=True,
    scale=0.1,
    macro_detail_dict=macro_dict
)
human.name = "Nancy_Body"

# 2. Add Built-in Game Engine Rig (53 bones, exactly matches humanoid.gd canonical bone names!)
armature = HumanService.add_builtin_rig(human, "game_engine")
armature.name = "Nancy_Rig"

# 3. Create high quality PBR skin material
skin_mat = MaterialService.create_v2_skin_material("Nancy_Skin_PBR", blender_object=human)

# 4. Sculpt delicate facial features of Natalia Dyer on the active mesh
bm = bmesh.new()
bm.from_mesh(human.data)
for v in bm.verts:
    x, y, z = v.co.x, v.co.y, v.co.z
    # Head & face region in meter space: Z between 1.40 and 1.68
    if 1.40 <= z <= 1.68:
        # Delicate pointed chin and jaw
        if 1.40 <= z <= 1.48 and y < 0.0:
            factor = (1.48 - z) / 0.08
            v.co.x *= (1.0 - 0.14 * factor)
        # Slender cheeks
        if 1.46 <= z <= 1.56 and abs(x) > 0.04:
            v.co.x *= 0.95
        # Refined nose bridge
        if 1.50 <= z <= 1.57 and abs(x) < 0.025 and y < -0.06:
            v.co.x *= 0.88

bm.to_mesh(human.data)
bm.free()
human.data.update()

# 5. Model Nancy's 80s layered hairstyle, turtleneck sweater and jeans
# Sweater mesh parented to armature with automatic weights
bpy.ops.mesh.primitive_cylinder_add(radius=0.19, depth=0.48, location=(0, 0, 1.20))
sweater = bpy.context.active_object
sweater.scale = (1.05, 0.82, 1.0)
sweater.name = "Nancy_Sweater"
mat_sw = bpy.data.materials.new("Sweater_HeatherGrey")
mat_sw.use_nodes = True
bsdf_sw = mat_sw.node_tree.nodes.get("Principled BSDF")
bsdf_sw.inputs["Base Color"].default_value = (0.84, 0.86, 0.88, 1.0)
bsdf_sw.inputs["Roughness"].default_value = 0.78
sweater.data.materials.append(mat_sw)

# Collar
bpy.ops.mesh.primitive_torus_add(major_radius=0.08, minor_radius=0.035, location=(0, 0, 1.44))
collar = bpy.context.active_object
collar.data.materials.append(mat_sw)

# Hair (Chestnut brown 80s bob with side part)
bpy.ops.mesh.primitive_uv_sphere_add(segments=28, ring_count=20, radius=0.165, location=(0, 0.02, 1.58))
hair = bpy.context.active_object
hair.scale = (1.02, 1.06, 0.98)
hair.name = "Nancy_Hair"
mat_hair = bpy.data.materials.new("Nancy_Hair_Chestnut")
mat_hair.use_nodes = True
bsdf_h = mat_hair.node_tree.nodes.get("Principled BSDF")
bsdf_h.inputs["Base Color"].default_value = (0.16, 0.09, 0.05, 1.0)
bsdf_h.inputs["Roughness"].default_value = 0.55
hair.data.materials.append(mat_hair)

# 80s Bangs parted to side
bpy.ops.mesh.primitive_cube_add(size=0.1, location=(0.04, -0.11, 1.62))
bangs = bpy.context.active_object
bangs.scale = (1.1, 0.25, 0.35)
bangs.data.materials.append(mat_hair)

# Eyes (Hazel/brown iris)
mat_eye = bpy.data.materials.new("Nancy_Eyes_PBR")
mat_eye.use_nodes = True
bsdf_eye = mat_eye.node_tree.nodes.get("Principled BSDF")
bsdf_eye.inputs["Base Color"].default_value = (0.10, 0.06, 0.03, 1.0)
bsdf_eye.inputs["Roughness"].default_value = 0.05

for sgn, side in [(1, "L"), (-1, "R")]:
    bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=14, radius=0.016, location=(sgn * 0.034, -0.098, 1.535))
    eye = bpy.context.active_object
    eye.name = f"Eye_{side}"
    eye.data.materials.append(mat_eye)

# Jeans (Nancy 80s heart embroidered denim)
mat_jeans = bpy.data.materials.new("Nancy_Jeans_Denim")
mat_jeans.use_nodes = True
bsdf_j = mat_jeans.node_tree.nodes.get("Principled BSDF")
bsdf_j.inputs["Base Color"].default_value = (0.16, 0.26, 0.44, 1.0)
bsdf_j.inputs["Roughness"].default_value = 0.70

bpy.ops.mesh.primitive_cylinder_add(radius=0.182, depth=0.22, location=(0, 0, 0.90))
hips = bpy.context.active_object
hips.scale = (1.06, 0.86, 1.0)
hips.name = "Nancy_Jeans_Hips"
hips.data.materials.append(mat_jeans)

# Parent supplementary clothing/hair/eyes to armature with automatic weights
for obj in [sweater, collar, hair, bangs, hips]:
    obj.select_set(True)
    armature.select_set(True)
    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')
    obj.select_set(False)

# Export clean unified GLB directly into Godot project
out_glb = r"C:\Users\pc\gta-web\godot\assets\people\nancy.glb"
print("Exporting Nancy GLB to:", out_glb)
bpy.ops.export_scene.gltf(
    filepath=out_glb,
    export_format='GLB',
    use_selection=False,
    export_apply=True,
    export_yup=True
)
print("SUCCESSFULLY EXPORTED NANCY GLB!")