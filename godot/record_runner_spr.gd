extends SceneTree

var nancy_inst: Node3D
var mirror: MeshInstance3D
var mud_decal: Decal
var main_cam: Camera3D
var sweat_material: ShaderMaterial
var sweat_intensity: float = 0.0
var frame_count: int = 0
const MAX_FRAMES: int = 150

func _initialize() -> void:
	_setup_world()
	_setup_camera()
	_setup_room()
	_setup_character()
	_setup_smart_planar_mirror()
	_setup_decal()

func _setup_world() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.18, 0.20, 0.24)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.85, 0.85, 0.87)
	env.ambient_light_energy = 0.95
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC

	var world_env := WorldEnvironment.new()
	world_env.environment = env
	root.add_child(world_env)

	var sun := DirectionalLight3D.new()
	root.add_child(sun)
	sun.position = Vector3(1.5, 3.2, 2.2)
	sun.look_at(Vector3(0.0, 1.0, -0.6), Vector3.UP)
	sun.shadow_enabled = true
	sun.light_energy = 1.15
	sun.light_color = Color(1.0, 0.98, 0.94)

	var fill := DirectionalLight3D.new()
	root.add_child(fill)
	fill.position = Vector3(-2.0, 2.5, -2.2)
	fill.look_at(Vector3(0.0, 1.0, -0.6), Vector3.UP)
	fill.light_energy = 0.45
	fill.light_color = Color(0.82, 0.88, 1.0)

func _setup_camera() -> void:
	main_cam = Camera3D.new()
	main_cam.name = "Camera"
	root.add_child(main_cam)
	main_cam.position = Vector3(0.35, 1.45, 1.2)
	main_cam.look_at(Vector3(0.0, 1.25, -1.6), Vector3.UP)
	main_cam.current = true
	main_cam.fov = 48.0

func _setup_room() -> void:
	var floor := MeshInstance3D.new()
	var plane := PlaneMesh.new()
	plane.size = Vector2(8.0, 8.0)
	floor.mesh = plane
	var fmat := StandardMaterial3D.new()
	fmat.albedo_color = Color(0.24, 0.20, 0.16)
	fmat.roughness = 0.4
	floor.material_override = fmat
	root.add_child(floor)

	var rug := MeshInstance3D.new()
	var rug_mesh := PlaneMesh.new()
	rug_mesh.size = Vector2(2.4, 2.4)
	rug.mesh = rug_mesh
	var rmat := StandardMaterial3D.new()
	rmat.albedo_color = Color(0.65, 0.14, 0.20)
	rmat.roughness = 0.88
	rug.material_override = rmat
	rug.position = Vector3(0.0, 0.015, -0.6)
	root.add_child(rug)

func _setup_character() -> void:
	var nancy_scene = load("res://assets/people/nancy.glb") as PackedScene
	nancy_inst = nancy_scene.instantiate()
	nancy_inst.position = Vector3(0.0, 0.0, -0.6)
	nancy_inst.rotation = Vector3(0.0, PI, 0.0)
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
					if mat.albedo_texture:
						sweat_material.set_shader_parameter("albedo_texture", mat.albedo_texture)
					sweat_material.set_shader_parameter("albedo_color", Color(1.0, 1.0, 1.0, 1.0))
					sweat_material.set_shader_parameter("sweat_intensity", 0.0)
					sweat_material.set_shader_parameter("base_roughness", 0.58)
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
				elif c.name == "Nancy_Eyes":
					m.roughness = 0.08

				c.set_surface_override_material(0, m)

func _setup_smart_planar_mirror() -> void:
	var frame := MeshInstance3D.new()
	var frame_box := BoxMesh.new()
	frame_box.size = Vector3(2.0, 2.4, 0.06)
	frame.mesh = frame_box
	frame.position = Vector3(0.0, 1.30, -1.63)
	var fmat := StandardMaterial3D.new()
	fmat.albedo_color = Color(0.88, 0.76, 0.35)
	fmat.metallic = 0.90
	fmat.roughness = 0.22
	frame.material_override = fmat
	root.add_child(frame)

	mirror = MeshInstance3D.new()
	var qm := QuadMesh.new()
	qm.size = Vector2(1.9, 2.3)
	mirror.mesh = qm
	mirror.position = Vector3(0.0, 1.30, -1.6)

	# Attach Smart Planar Reflector plugin
	var reflector_script = load("res://addons/smart_planar_reflector/Internal/PlanarReflector.gd") as GDScript
	mirror.set_script(reflector_script)

	var ref_mat = load("res://addons/smart_planar_reflector/mat_planar_reflection.tres") as ShaderMaterial
	mirror.set_surface_override_material(0, ref_mat)

	mirror.set("camera_override", main_cam)
	mirror.set("render_disable_layer", -1)
	mirror.set("resolution_scale", 1.0)
	root.add_child(mirror)

	mirror.call("init_mirror")
	mirror.set("reflection_enabled", true)
	print("Smart Planar Reflector initialized and running!")

func _setup_decal() -> void:
	mud_decal = Decal.new()
	var mud_tex = load("res://assets/fx/mud_splatter.png") as Texture2D
	mud_decal.texture_albedo = mud_tex
	mud_decal.size = Vector3(0.85, 0.95, 0.85)
	mud_decal.position = Vector3(0.0, 0.75, -0.6)
	mud_decal.albedo_mix = 0.0
	root.add_child(mud_decal)

func _process(delta: float) -> bool:
	frame_count += 1
	var t = frame_count * 0.0333

	if sweat_material:
		sweat_intensity = clampf((t - 0.5) / 2.5, 0.0, 0.95)
		sweat_material.set_shader_parameter("sweat_intensity", sweat_intensity)

	if mud_decal:
		var mud = clampf((t - 1.2) / 2.0, 0.0, 0.95)
		mud_decal.albedo_mix = mud

	var cam_angle = 0.25 + sin(t * 0.8) * 0.35
	var cam_dist = 2.2
	main_cam.position.x = sin(cam_angle) * cam_dist
	main_cam.position.z = cos(cam_angle) * cam_dist - 0.5
	main_cam.position.y = 1.42 + sin(t * 0.5) * 0.08
	main_cam.look_at(Vector3(0.0, 1.20, -1.2), Vector3.UP)

	if frame_count % 15 == 0:
		print("Recorded frame: ", frame_count, "/", MAX_FRAMES)
		var img = root.get_texture().get_image()
		if img:
			var save_path = "C:/Users/pc/Desktop/GTA_Overhaul_Verification_Screenshots/Nancy_Movie_Frames/frame_%03d.png" % frame_count
			img.save_png(save_path)

	if frame_count >= MAX_FRAMES:
		print("RECORDING COMPLETE!")
		quit(0)
		return true
	return false
