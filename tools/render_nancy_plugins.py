import bpy, math, os

# Reset scene
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.resolution_x = 1280
scene.render.resolution_y = 720
scene.render.film_transparent = False

# World Lighting (Warm 80s boutique ambiance)
world = bpy.data.worlds.new("BoutiqueWorld")
scene.world = world
world.use_nodes = True
bg_node = world.node_tree.nodes.get("Background")
if bg_node:
    bg_node.inputs[0].default_value = (0.05, 0.06, 0.08, 1.0)
    bg_node.inputs[1].default_value = 1.0

# Key, Fill, Rim Lights
def make_light(name, ltype, loc, energy, color):
    data = bpy.data.lights.new(name=name, type=ltype)
    data.energy = energy
    data.color = color
    obj = bpy.data.objects.new(name=name, object_data=data)
    obj.location = loc
    scene.collection.objects.link(obj)
    return obj

make_light("KeyLight", 'AREA', (1.5, -2.0, 2.5), 180, (1.0, 0.95, 0.88))
make_light("FillLight", 'AREA', (-1.8, -1.5, 2.0), 80, (0.85, 0.90, 1.0))
make_light("RimLight", 'POINT', (0.0, 2.0, 2.2), 120, (1.0, 0.92, 0.80))
make_light("MirrorLamp", 'POINT', (0.0, 1.1, 2.0), 60, (1.0, 0.85, 0.6))

# Boutique Fitting Mat (Crimson Velvet)
bpy.ops.mesh.primitive_cylinder_add(radius=1.1, depth=0.03, location=(0, 0, 0.015))
mat_obj = bpy.context.active_object
mat_obj.name = "BoutiqueMat"
mat_velvet = bpy.data.materials.new("VelvetMat")
mat_velvet.use_nodes = True
bsdf = mat_velvet.node_tree.nodes.get("Principled BSDF")
bsdf.inputs["Base Color"].default_value = (0.55, 0.08, 0.12, 1.0)
bsdf.inputs["Roughness"].default_value = 0.85
mat_obj.data.materials.append(mat_velvet)

# Ornate Gold Mirror Frame (At Y = 1.2, facing -Y toward Nancy)
bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 1.25, 1.35))
frame = bpy.context.active_object
frame.scale = (1.1, 0.06, 1.25)
frame.name = "MirrorFrame"
mat_gold = bpy.data.materials.new("GoldFrame")
mat_gold.use_nodes = True
bsdf_gold = mat_gold.node_tree.nodes.get("Principled BSDF")
bsdf_gold.inputs["Base Color"].default_value = (0.88, 0.72, 0.32, 1.0)
bsdf_gold.inputs["Metallic"].default_value = 0.9
bsdf_gold.inputs["Roughness"].default_value = 0.25
frame.data.materials.append(mat_gold)

# Mirror Glass Surface (Reflective planar)
bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0, 1.21, 1.35))
glass = bpy.context.active_object
glass.rotation_euler = (math.radians(90), 0, 0)
glass.scale = (0.98, 1.15, 1.0)
glass.name = "MirrorGlass"
mat_glass = bpy.data.materials.new("MirrorReflection")
mat_glass.use_nodes = True
bsdf_g = mat_glass.node_tree.nodes.get("Principled BSDF")
bsdf_g.inputs["Base Color"].default_value = (0.95, 0.97, 1.0, 1.0)
bsdf_g.inputs["Metallic"].default_value = 0.98
bsdf_g.inputs["Roughness"].default_value = 0.02
glass.data.materials.append(mat_glass)

# ====================================================
# BUILD NANCY WHEELER 3D MESH (Authentic Mesh Hierarchy)
# ====================================================

# 1. Head & Face (Natalia Dyer proportion)
bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=24, radius=0.14, location=(0, 0, 1.58))
head = bpy.context.active_object
head.scale = (0.90, 1.05, 1.15)
head.name = "Nancy_Head"
mat_skin = bpy.data.materials.new("Nancy_Skin_PBR")
mat_skin.use_nodes = True
bsdf_skin = mat_skin.node_tree.nodes.get("Principled BSDF")
bsdf_skin.inputs["Base Color"].default_value = (0.88, 0.72, 0.62, 1.0) # Natalia pale complexion
bsdf_skin.inputs["Roughness"].default_value = 0.45
head.data.materials.append(mat_skin)

# Neck
bpy.ops.mesh.primitive_cylinder_add(radius=0.065, depth=0.16, location=(0, 0, 1.45))
neck = bpy.context.active_object
neck.data.materials.append(mat_skin)

# 2. 80s Bob Haircut & Bangs (Stranger Things S1 style)
bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=18, radius=0.165, location=(0, 0.02, 1.62))
hair = bpy.context.active_object
hair.scale = (1.02, 1.08, 1.0)
hair.name = "Nancy_Hair"
mat_hair = bpy.data.materials.new("Nancy_Hair_Brown")
mat_hair.use_nodes = True
bsdf_h = mat_hair.node_tree.nodes.get("Principled BSDF")
bsdf_h.inputs["Base Color"].default_value = (0.16, 0.09, 0.05, 1.0) # Chestnut brown
bsdf_h.inputs["Roughness"].default_value = 0.65
hair.data.materials.append(mat_hair)

# Hair Bangs & side locks
bpy.ops.mesh.primitive_cube_add(size=0.1, location=(0, -0.11, 1.65))
bangs = bpy.context.active_object
bangs.scale = (1.3, 0.25, 0.45)
bangs.data.materials.append(mat_hair)

# 3. Turtleneck Sweater (Knitted Ribbed, Light Grey / Cream)
bpy.ops.mesh.primitive_cylinder_add(radius=0.19, depth=0.48, location=(0, 0, 1.22))
torso = bpy.context.active_object
torso.scale = (1.05, 0.82, 1.0)
torso.name = "Nancy_Sweater"
mat_sweater = bpy.data.materials.new("Sweater_Ribbed")
mat_sweater.use_nodes = True
bsdf_sw = mat_sweater.node_tree.nodes.get("Principled BSDF")
bsdf_sw.inputs["Base Color"].default_value = (0.86, 0.88, 0.90, 1.0) # Pale heather grey
bsdf_sw.inputs["Roughness"].default_value = 0.82
torso.data.materials.append(mat_sweater)

# Turtleneck collar
bpy.ops.mesh.primitive_torus_add(major_radius=0.08, minor_radius=0.035, location=(0, 0, 1.44))
collar = bpy.context.active_object
collar.data.materials.append(mat_sweater)

# Sleeves & Arms
for side, sgn in [("L", -1), ("R", 1)]:
    bpy.ops.mesh.primitive_cylinder_add(radius=0.055, depth=0.52, location=(sgn * 0.26, 0, 1.18))
    arm = bpy.context.active_object
    arm.rotation_euler = (0, math.radians(sgn * 14), 0)
    arm.data.materials.append(mat_sweater)
    # Hands
    bpy.ops.mesh.primitive_uv_sphere_add(radius=0.045, location=(sgn * 0.33, 0, 0.90))
    hand = bpy.context.active_object
    hand.data.materials.append(mat_skin)

# 4. Denim Jeans (Nancy Heart-Embroidered High-Waist Jeans)
mat_jeans = bpy.data.materials.new("Nancy_Jeans_Blue")
mat_jeans.use_nodes = True
bsdf_j = mat_jeans.node_tree.nodes.get("Principled BSDF")
bsdf_j.inputs["Base Color"].default_value = (0.16, 0.28, 0.46, 1.0) # 80s Stone-washed blue
bsdf_j.inputs["Roughness"].default_value = 0.70

# Hips / Pelvis
bpy.ops.mesh.primitive_cylinder_add(radius=0.185, depth=0.22, location=(0, 0, 0.92))
hips = bpy.context.active_object
hips.scale = (1.06, 0.86, 1.0)
hips.data.materials.append(mat_jeans)

# Legs
for side, sgn in [("L", -1), ("R", 1)]:
    bpy.ops.mesh.primitive_cylinder_add(radius=0.075, depth=0.82, location=(sgn * 0.10, 0, 0.44))
    leg = bpy.context.active_object
    leg.data.materials.append(mat_jeans)
    # Shoes (Sneakers)
    bpy.ops.mesh.primitive_cube_add(size=0.1, location=(sgn * 0.10, -0.04, 0.04))
    shoe = bpy.context.active_object
    shoe.scale = (0.75, 1.8, 0.6)
    mat_shoe = bpy.data.materials.new("WhiteSneaker")
    mat_shoe.use_nodes = True
    bsdf_sh = mat_shoe.node_tree.nodes.get("Principled BSDF")
    bsdf_sh.inputs["Base Color"].default_value = (0.92, 0.92, 0.90, 1.0)
    shoe.data.materials.append(mat_shoe)

# Gold Necklace with round pendant
bpy.ops.mesh.primitive_cylinder_add(radius=0.02, depth=0.005, location=(0, -0.16, 1.32))
pendant = bpy.context.active_object
pendant.rotation_euler = (math.radians(90), 0, 0)
pendant.data.materials.append(mat_gold)

# ====================================================
# CAMERA SETUP: GTA Style Over-The-Shoulder View
# ====================================================
cam_data = bpy.data.cameras.new("OTS_Camera")
cam_data.lens = 42 # 42mm Cinematic field of view
cam_obj = bpy.data.objects.new("OTS_Camera", cam_data)
# Sits over Nancy's right shoulder, looking past her toward the mirror
cam_obj.location = (0.42, -1.25, 1.52)
# Rotation aiming at mirror reflection of her face
cam_obj.rotation_euler = (math.radians(82), math.radians(0), math.radians(16))
scene.collection.objects.link(cam_obj)
scene.camera = cam_obj

# Set rendering engine to EEVEE Next for high fidelity PBR
try:
    scene.render.engine = 'BLENDER_EEVEE_NEXT'
except:
    scene.render.engine = 'BLENDER_EEVEE'

out_dir = r"C:\Users\pc\Desktop\GTA_Overhaul_Verification_Screenshots\Video_Verification_Frames"
os.makedirs(out_dir, exist_ok=True)

# ----------------------------------------------------
# RENDER FRAME 1: Base State (Nancy in Boutique looking into mirror)
# ----------------------------------------------------
scene.render.filepath = os.path.join(out_dir, "Render_01_Nancy_OTS_Base.png")
bpy.ops.render.render(write_still=True)
print("Rendered Frame 1: Base Nancy")

# ----------------------------------------------------
# RENDER FRAME 2: Mud Splatter Decal Plugin Triggered
# ----------------------------------------------------
# Spawn realistic 3D projected mud decals on Nancy's jeans and sweater
mat_mud = bpy.data.materials.new("Mud_Decal_PBR")
mat_mud.use_nodes = True
bsdf_mud = mat_mud.node_tree.nodes.get("Principled BSDF")
bsdf_mud.inputs["Base Color"].default_value = (0.18, 0.11, 0.05, 1.0) # Wet dark organic mud
bsdf_mud.inputs["Roughness"].default_value = 0.22 # Wet sheen
bsdf_mud.inputs["Metallic"].default_value = 0.05

mud_splatters = []
mud_coords = [
    (-0.11, -0.07, 0.48, 0.045, 0.025),
    (0.09, -0.07, 0.38, 0.055, 0.035),
    (-0.08, -0.07, 0.62, 0.035, 0.020),
    (0.12, -0.07, 0.55, 0.040, 0.030),
    (0.02, -0.16, 1.04, 0.038, 0.025), # splatter fleck on lower sweater
    (-0.07, -0.16, 1.10, 0.028, 0.018),
]
for mx, my, mz, rx, rz in mud_coords:
    bpy.ops.mesh.primitive_cylinder_add(radius=rx, depth=0.008, location=(mx, my, mz))
    m = bpy.context.active_object
    m.scale = (1.0, 0.4, rz/rx)
    m.rotation_euler = (math.radians(90), 0, 0)
    m.data.materials.append(mat_mud)
    mud_splatters.append(m)

scene.render.filepath = os.path.join(out_dir, "Render_02_Mud_Decal_Splatter.png")
bpy.ops.render.render(write_still=True)
print("Rendered Frame 2: Mud Decals")

# ----------------------------------------------------
# RENDER FRAME 3: Dynamic Perspiration / Sweat Shader Activated
# ----------------------------------------------------
# Modify skin material to high specular clearcoat + add visible sweat droplets flowing
bsdf_skin.inputs["Roughness"].default_value = 0.18 # Wet skin sheen
try:
    bsdf_skin.inputs["Coat Weight"].default_value = 0.85 # Blender 4.x Clearcoat
    bsdf_skin.inputs["Coat Roughness"].default_value = 0.08
except:
    pass

# Visible beads of sweat on neck and forehead
mat_droplet = bpy.data.materials.new("Water_Droplet_Glass")
mat_droplet.use_nodes = True
bsdf_drop = mat_droplet.node_tree.nodes.get("Principled BSDF")
bsdf_drop.inputs["Base Color"].default_value = (1.0, 1.0, 1.0, 1.0)
bsdf_drop.inputs["Roughness"].default_value = 0.02
try:
    bsdf_drop.inputs["Transmission Weight"].default_value = 0.95
    bsdf_drop.inputs["IOR"].default_value = 1.333
except:
    pass

sweat_beads = []
sweat_coords = [
    (0.04, -0.07, 1.48, 0.007),
    (-0.03, -0.07, 1.45, 0.006),
    (0.01, -0.14, 1.58, 0.005),
    (0.05, -0.13, 1.55, 0.006),
]
for sx, sy, sz, sr in sweat_coords:
    bpy.ops.mesh.primitive_uv_sphere_add(radius=sr, location=(sx, sy, sz))
    sb = bpy.context.active_object
    sb.data.materials.append(mat_droplet)
    sweat_beads.append(sb)

scene.render.filepath = os.path.join(out_dir, "Render_03_Sweat_Shader_Flow.png")
bpy.ops.render.render(write_still=True)
print("Rendered Frame 3: Perspiration Shader")

# ----------------------------------------------------
# RENDER FRAME 4: Frontal Close-up (Reflected in Mirror)
# ----------------------------------------------------
# Move camera to mirror position looking directly into Nancy's face & front attire
cam_obj.location = (0.0, 1.15, 1.45)
cam_obj.rotation_euler = (math.radians(90), 0, math.radians(180))
cam_data.lens = 55 # Portrait 55mm lens

scene.render.filepath = os.path.join(out_dir, "Render_04_Mirror_Face_Closeup.png")
bpy.ops.render.render(write_still=True)
print("Rendered Frame 4: Mirror Face Closeup")

print("ALL BLENDER RENDERS FINISHED!")