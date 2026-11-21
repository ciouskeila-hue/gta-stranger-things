extends SceneTree

var nancy_inst: Node3D
var main_cam: Camera3D
var frame_count: int = 0

func _initialize() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.18, 0.20, 0.24)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.85, 0.85, 0.88)
	env.ambient_light_energy = 0.90
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	
	var world_env := WorldEnvironment.new()
	world_env.environment = env
	root.add_child(world_env)
	
	# Key studio light directly facing face
	var sun := DirectionalLight3D.new()
	root.add_child(sun)
	sun.position = Vector3(0.5, 1.8, 2.0)
	sun.look_at_from_position(sun.position, Vector3(0.0, 1.25, 0.0), Vector3.UP)
	sun.light_energy = 1.2
	sun.light_color = Color(1.0, 0.98, 0.95)

	# Soft fill light
	var fill := DirectionalLight3D.new()
	root.add_child(fill)
	fill.position = Vector3(-1.0, 1.4, 1.8)
	fill.look_at_from_position(fill.position, Vector3(0.0, 1.25, 0.0), Vector3.UP)
	fill.light_energy = 0.6
	fill.light_color = Color(0.85, 0.90, 1.0)

	# Camera directly at eye level (Z=0.75m distance, Y=1.23m)
	main_cam = Camera3D.new()
	main_cam.name = "Camera"
	root.add_child(main_cam)
	main_cam.position = Vector3(0.0, 1.23, 0.75)
	main_cam.look_at_from_position(main_cam.position, Vector3(0.0, 1.23, 0.0), Vector3.UP)
	main_cam.current = true
	main_cam.fov = 30.0

	var nancy_scene = load("res://assets/people/nancy.glb") as PackedScene
	nancy_inst = nancy_scene.instantiate()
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
					var sm := ShaderMaterial.new()
					sm.shader = sweat_shader
					if mat.albedo_texture:
						sm.set_shader_parameter("albedo_texture", mat.albedo_texture)
					sm.set_shader_parameter("albedo_color", Color(1.0, 1.0, 1.0, 1.0))
					sm.set_shader_parameter("sweat_intensity", 0.65)
					sm.set_shader_parameter("base_roughness", 0.52)
					c.set_surface_override_material(0, sm)
					continue
				elif c.name == "Nancy_Hair":
					m.albedo_color = Color(0.24, 0.13, 0.08)
					m.roughness = 0.45
				c.set_surface_override_material(0, m)

func _process(delta: float) -> bool:
	frame_count += 1
	if frame_count == 25:
		var img = root.get_texture().get_image()
		if img:
			var save_path = "C:/Users/pc/Desktop/GTA_Overhaul_Verification_Screenshots/Nancy_Front_View/nancy_portrait.png"
			img.save_png(save_path)
			print("PORTRAIT CAPTURED!")
			quit(0)
			return true
	return false