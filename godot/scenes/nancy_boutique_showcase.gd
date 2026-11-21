extends Node3D

var nancy_rig: Node3D
var mirror: MeshInstance3D
var mud_decal: Decal
var main_cam: Camera3D
var light: DirectionalLight3D
var fill_light: DirectionalLight3D
var boutique_rug: MeshInstance3D

var elapsed: float = 0.0
var sweat_material: ShaderMaterial
var sweat_intensity: float = 0.0

func _ready() -> void:
	print("--- BOUTIQUE SHOWCASE INITIALIZING ---")
	_setup_environment()
	_setup_camera()
	_setup_boutique_room()
	_setup_nancy()
	_setup_smart_planar_mirror()
	_setup_mud_decal()
	print("--- BOUTIQUE SHOWCASE READY ---")

func _setup_environment() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.18, 0.20, 0.24)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.82, 0.82, 0.84)
	env.ambient_light_energy = 0.95
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	
	var world_env := WorldEnvironment.new()
	world_env.environment = env
	add_child(world_env)
	
	# Key Light (Front-Right warm studio light)
	light = DirectionalLight3D.new()
	light.position = Vector3(1.8, 3.5, 2.5)
	light.look_at(Vector3(0.0, 1.0, -0.6), Vector3.UP)
	light.shadow_enabled = true
	light.light_energy = 1.15
	light.light_color = Color(1.0, 0.97, 0.92)
	add_child(light)

	# Soft rim/fill light (Prevents harsh backshadows)
	fill_light = DirectionalLight3D.new()
	fill_light.position = Vector3(-2.2, 2.8, -2.5)
	fill_light.look_at(Vector3(0.0, 1.0, -0.6), Vector3.UP)
	fill_light.light_energy = 0.45
	fill_light.light_color = Color(0.85, 0.90, 1.0)
	add_child(fill_light)

func _setup_camera() -> void:
	main_cam = Camera3D.new()
	main_cam.name = "MainCamera"
	# Initial position looking over Nancy's shoulder into the mirror
	main_cam.position = Vector3(0.35, 1.48, 1.4)
	main_cam.look_at(Vector3(0.0, 1.25, -1.6), Vector3.UP)
	main_cam.current = true
	main_cam.fov = 48.0
	add_child(main_cam)

func _setup_boutique_room() -> void:
	# Boutique hardwood parquet floor
	var floor_mesh := MeshInstance3D.new()
	var plane := PlaneMesh.new()
	plane.size = Vector2(10.0, 10.0)
	floor_mesh.mesh = plane
	var fmat := StandardMaterial3D.new()
	fmat.albedo_color = Color(0.28, 0.23, 0.18)
	fmat.roughness = 0.35
	floor_mesh.material_override = fmat
	add_child(floor_mesh)
	
	# Fitting room velvet rug
	boutique_rug = MeshInstance3D.new()
	var rug_mesh := PlaneMesh.new()
	rug_mesh.size = Vector2(2.6, 2.6)
	boutique_rug.mesh = rug_mesh
	var rmat := StandardMaterial3D.new()
	rmat.albedo_color = Color(0.68, 0.14, 0.20) # Crimson boutique velvet
	rmat.roughness = 0.88
	boutique_rug.material_override = rmat
	boutique_rug.position = Vector3(0.0, 0.015, -0.6)
	add_child(boutique_rug)

func _setup_nancy() -> void:
	var rig_script = load("res://scripts/rig.gd") as GDScript
	nancy_rig = rig_script.new()
	# Position on the velvet rug, facing the mirror at Z = -1.6
	nancy_rig.position = Vector3(0.0, 0.0, -0.6)
	nancy_rig.rotation = Vector3(0.0, PI, 0.0)
	add_child(nancy_rig)
	var ok = nancy_rig.build("nancy")
	print("Nancy rig build status: ", ok)
	
	# Fix materials on imported meshes: change transparency from ALPHA_HASH (4) to DISABLED (0)
	# and apply natural Nancy Wheeler colors
	var skel = nancy_rig.get_node_or_null("Nancy_Rig/Skeleton3D")
	if skel:
		for child in skel.get_children():
			if child is MeshInstance3D:
				var mat = child.get_active_material(0)
				if mat is StandardMaterial3D:
					var new_mat := mat.duplicate() as StandardMaterial3D
					new_mat.transparency = BaseMaterial3D.TRANSPARENCY_DISABLED
					new_mat.cull_mode = BaseMaterial3D.CULL_BACK
					new_mat.shading_mode = BaseMaterial3D.SHADING_MODE_PER_PIXEL
					
					if child.name == "Nancy_Body":
						# Nancy natural porcelain skin
						new_mat.albedo_color = Color(0.96, 0.86, 0.80)
						new_mat.roughness = 0.60
						# Setup sweat shader
						var sweat_shader = load("res://assets/fx/sweat_skin.gdshader") as Shader
						sweat_material = ShaderMaterial.new()
						sweat_material.shader = sweat_shader
						sweat_material.set_shader_parameter("albedo_color", Color(0.96, 0.86, 0.80, 1.0))
						sweat_material.set_shader_parameter("sweat_intensity", 0.0)
						sweat_material.set_shader_parameter("base_roughness", 0.60)
						child.set_surface_override_material(0, sweat_material)
						continue
					elif child.name == "Nancy_Sweater":
						# Dusty rose knit sweater
						new_mat.albedo_color = Color(0.72, 0.38, 0.42)
						new_mat.roughness = 0.85
					elif child.name == "Nancy_Pants":
						# Denim shorts
						new_mat.albedo_color = Color(0.24, 0.35, 0.52)
						new_mat.roughness = 0.70
					elif child.name == "Nancy_Hair":
						# Chestnut brown 80s layered hair
						new_mat.albedo_color = Color(0.20, 0.11, 0.07)
						new_mat.roughness = 0.48
					elif child.name == "Nancy_Shoes":
						# Black ballet flats
						new_mat.albedo_color = Color(0.12, 0.10, 0.10)
						new_mat.roughness = 0.35
					elif child.name == "Nancy_Eyebrows" or child.name == "Nancy_Eyelashes":
						new_mat.albedo_color = Color(0.12, 0.08, 0.05)
						new_mat.roughness = 0.60
					
					child.set_surface_override_material(0, new_mat)

func _setup_smart_planar_mirror() -> void:
	# Mirror frame (Gold gilded ornate mirror)
	var frame := MeshInstance3D.new()
	var frame_box := BoxMesh.new()
	frame_box.size = Vector3(2.1, 2.5, 0.06)
	frame.mesh = frame_box
	frame.position = Vector3(0.0, 1.30, -1.63)
	var fmat := StandardMaterial3D.new()
	fmat.albedo_color = Color(0.88, 0.76, 0.38) # Gilded gold
	fmat.metallic = 0.90
	fmat.roughness = 0.22
	frame.material_override = fmat
	add_child(frame)
	
	# Planar Reflector plugin mirror
	mirror = MeshInstance3D.new()
	mirror.name = "SmartPlanarMirror"
	var qm := QuadMesh.new()
	qm.size = Vector2(2.0, 2.4)
	mirror.mesh = qm
	mirror.position = Vector3(0.0, 1.30, -1.6)
	mirror.rotation = Vector3(0.0, 0.0, 0.0)
	
	var reflector_script = load("res://addons/smart_planar_reflector/Internal/PlanarReflector.gd") as GDScript
	mirror.set_script(reflector_script)
	
	var ref_mat = load("res://addons/smart_planar_reflector/mat_planar_reflection.tres") as ShaderMaterial
	mirror.set_surface_override_material(0, ref_mat)
	
	mirror.set("camera_override", main_cam)
	mirror.set("render_disable_layer", -1)
	mirror.set("resolution_scale", 1.0)
	add_child(mirror)
	
	mirror.call("init_mirror")
	mirror.set("reflection_enabled", true)
	print("Smart Planar Reflector mirror successfully configured and enabled!")

func _setup_mud_decal() -> void:
	mud_decal = Decal.new()
	mud_decal.name = "MudSplatterDecal"
	var mud_tex = load("res://assets/fx/mud_splatter.png") as Texture2D
	mud_decal.texture_albedo = mud_tex
	# Project mud onto Nancy's sweater, shorts, and legs
	mud_decal.size = Vector3(0.85, 0.95, 0.85)
	mud_decal.position = Vector3(0.0, 0.75, -0.6)
	mud_decal.albedo_mix = 0.0 # Starts pristine clean
	add_child(mud_decal)
	print("Decal projection attached for dynamic mud spattering!")

func _process(delta: float) -> void:
	elapsed += delta
	
	# 1. Animate Nancy walking in boutique (procedural IK gait)
	if nancy_rig and nancy_rig.has_method("animate"):
		var speed = 1.6 + sin(elapsed * 2.2) * 0.6
		nancy_rig.call("animate", delta, speed, false)
	
	# 2. Dynamic Perspiration: physical exertion causes sweat to build up
	if sweat_material:
		sweat_intensity = clampf((elapsed - 0.5) / 2.5, 0.0, 0.95)
		sweat_material.set_shader_parameter("sweat_intensity", sweat_intensity)
	
	# 3. Dynamic Mud Splattering: projected onto clothing & legs via Decal
	if mud_decal:
		var mud = clampf((elapsed - 1.2) / 2.0, 0.0, 0.92)
		mud_decal.albedo_mix = mud
	
	# 4. Cinematic camera orbit: smooth angle viewing Nancy, the mud on her clothes, and her mirror reflection
	if main_cam:
		var cam_angle = 0.25 + sin(elapsed * 0.7) * 0.35
		var cam_dist = 2.2
		main_cam.position.x = sin(cam_angle) * cam_dist
		main_cam.position.z = cos(cam_angle) * cam_dist - 0.5
		main_cam.position.y = 1.40 + sin(elapsed * 0.5) * 0.08
		main_cam.look_at(Vector3(0.0, 1.15, -1.2), Vector3.UP)