extends SceneTree

var nancy_inst: Node3D
var main_cam: Camera3D
var mud_decal: Decal
var sweat_material: ShaderMaterial
var frame_count: int = 0
const MAX_FRAMES: int = 40

func _initialize() -> void:
	# 1. Environment & 3-point lighting
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.22, 0.24, 0.28)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.85, 0.85, 0.88)
	env.ambient_light_energy = 0.85
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	
	var world_env := WorldEnvironment.new()
	world_env.environment = env
	root.add_child(world_env)
	
	# Key Light (Warm front studio light directly illuminating her face)
	var sun := DirectionalLight3D.new()
	sun.position = Vector3(1.2, 2.5, 2.8)
	sun.look_at(Vector3(0.0, 1.25, 0.0), Vector3.UP)
	sun.shadow_enabled = true
	sun.light_energy = 1.3
	sun.light_color = Color(1.0, 0.96, 0.92)
	root.add_child(sun)

	# Soft Fill Light
	var fill := DirectionalLight3D.new()
	fill.position = Vector3(-1.8, 1.8, 2.2)
	fill.look_at(Vector3(0.0, 1.25, 0.0), Vector3.UP)
	fill.light_energy = 0.55
	fill.light_color = Color(0.82, 0.88, 1.0)
	root.add_child(fill)

	# 2. Camera: Medium Front Close-up (Framing face, torso, sweater, and jeans)
	main_cam = Camera3D.new()
	main_cam.name = "Camera"
	main_cam.position = Vector3(0.0, 1.20, 1.6)
	main_cam.look_at(Vector3(0.0, 1.10, 0.0), Vector3.UP)
	main_cam.current = true
	main_cam.fov = 42.0
	root.add_child(main_cam)

	# 3. Nancy Model
	var nancy_scene = load("res://assets/people/nancy.glb") as PackedScene
	nancy_inst = nancy_scene.instantiate()
	# Face +Z directly toward camera
	nancy_inst.position = Vector3(0.0, 0.0, 0.0)
	nancy_inst.rotation = Vector3.ZERO
	root.add_child(nancy_inst)
	
	var skel = nancy_inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	for c in skel.get_children():
		if c is MeshInstance3D:
			var mat = c.get_active_material(0)
			if mat is StandardMaterial3D:
				var m := mat.duplicate() as StandardMaterial3D
				m.transparency = BaseMaterial3D.TRANSPARENCY_DISABLED
				m.cull_mode = BaseMaterial3D.CULL_BACK
				
				if c.name == "Nancy_Body":
					var sweat_shader = load("res://assets/fx/sweat_skin.gdshader") as Shader
					sweat_material = ShaderMaterial.new()
					sweat_material.shader = sweat_shader
					sweat_material.set_shader_parameter("albedo_color", Color(0.96, 0.86, 0.80, 1.0))
					sweat_material.set_shader_parameter("sweat_intensity", 0.75)
					sweat_material.set_shader_parameter("base_roughness", 0.55)
					c.set_surface_override_material(0, sweat_material)
					continue
				elif c.name == "Nancy_Sweater":
					m.albedo_color = Color(0.75, 0.42, 0.45)
					m.roughness = 0.82
				elif c.name == "Nancy_Pants":
					m.albedo_color = Color(0.28, 0.38, 0.55)
					m.roughness = 0.70
				elif c.name == "Nancy_Hair":
					m.albedo_color = Color(0.22, 0.12, 0.07)
					m.roughness = 0.50
				elif c.name == "Nancy_Shoes":
					m.albedo_color = Color(0.14, 0.12, 0.12)
					m.roughness = 0.40
				elif c.name == "Nancy_Eyebrows" or c.name == "Nancy_Eyelashes":
					m.albedo_color = Color(0.15, 0.10, 0.06)
					m.roughness = 0.60
				
				c.set_surface_override_material(0, m)

	# 4. Decal for mud splatter
	mud_decal = Decal.new()
	var mud_tex = load("res://assets/fx/mud_splatter.png") as Texture2D
	mud_decal.texture_albedo = mud_tex
	mud_decal.size = Vector3(0.85, 0.95, 0.85)
	mud_decal.position = Vector3(0.0, 0.75, 0.0)
	mud_decal.albedo_mix = 0.85
	root.add_child(mud_decal)

func _process(delta: float) -> bool:
	frame_count += 1
	var t = frame_count * 0.0333
	
	if nancy_inst:
		var skel = nancy_inst.get_node_or_null("Nancy_Rig/Skeleton3D") as Skeleton3D
		if skel:
			var spine_idx = skel.find_bone("spine_01")
			if spine_idx >= 0:
				skel.set_bone_pose_rotation(spine_idx, Quaternion(Vector3.UP, sin(t * 2.0) * 0.02))
			var head_idx = skel.find_bone("head")
			if head_idx >= 0:
				skel.set_bone_pose_rotation(head_idx, Quaternion(Vector3.RIGHT, sin(t * 1.5) * 0.03))

	if frame_count == 30:
		var img = root.get_texture().get_image()
		if img:
			var save_path = "C:/Users/pc/Desktop/GTA_Overhaul_Verification_Screenshots/Nancy_Front_View/nancy_front_closeup.png"
			img.save_png(save_path)
			print("SAVED FRONT VIEW TO: ", save_path)
	
	if frame_count >= MAX_FRAMES:
		quit(0)
		return true
	return false