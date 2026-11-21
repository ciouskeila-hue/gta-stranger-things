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
	print("--- INITIALIZING SHOWCASE SCENE ---")
	_setup_world()
	_setup_camera()
	_setup_room()
	_setup_character()
	_setup_mirror()
	_setup_decal()
	print("--- SCENE INITIALIZED ---")

func _setup_world() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.16, 0.18, 0.22)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.85, 0.85, 0.87)
	env.ambient_light_energy = 0.95
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	
	var world_env := WorldEnvironment.new()
	world_env.environment = env
	root.add_child(world_env)
	
	var sun := DirectionalLight3D.new()
	sun.position = Vector3(1.5, 3.2, 2.2)
	sun.look_at(Vector3(0.0, 1.0, -0.6), Vector3.UP)
	sun.shadow_enabled = true
	sun.light_energy = 1.2
	sun.light_color = Color(1.0, 0.98, 0.94)
	root.add_child(sun)

	var fill := DirectionalLight3D.new()
	fill.position = Vector3(-2.0, 2.5, -2.2)
	fill.look_at(Vector3(0.0, 1.0, -0.6), Vector3.UP)
	fill.light_energy = 0.45
	fill.light_color = Color(0.82, 0.88, 1.0)
	root.add_child(fill)

func _setup_camera() -> void:
	main_cam = Camera3D.new()
	main_cam.name = "MainCamera"
	main_cam.position = Vector3(0.25, 1.42, 1.35)
	main_cam.look_at(Vector3(0.0, 1.25, -1.6), Vector3.UP)
	main_cam.current = true
	main_cam.fov = 48.0
	root.add_child(main_cam)

func _setup_room() -> void:
	# Boutique hardwood floor
	var floor := MeshInstance3D.new()
	var plane := PlaneMesh.new()
	plane.size = Vector2(8.0, 8.0)
	floor.mesh = plane
	var fmat := StandardMaterial3D.new()
	fmat.albedo_color = Color(0.24, 0.20, 0.16)
	fmat.roughness = 0.4
	floor.material_override = fmat
	root.add_child(floor)
	
	# Fitting room velvet carpet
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
	nancy_inst.rotation = Vector3(0.0, PI, 0.0) # Face mirror at Z = -1.6
	root.add_child(nancy_inst)
	
	var skel = nancy_inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	for c in skel.get_children():
		if c is MeshInstance3D:
			var mat = c.get_active_material(0)
			if mat is StandardMaterial3D:
				var m := mat.duplicate() as StandardMaterial3D
				# Force disable transparency so clothes and hair don't render white/invisible!
				m.transparency = BaseMaterial3D.TRANSPARENCY_DISABLED
				m.cull_mode = BaseMaterial3D.CULL_BACK
				
				if c.name == "Nancy_Body":
					# Skin shader with perspiration
					var sweat_shader = load("res://assets/fx/sweat_skin.gdshader") as Shader
					sweat_material = ShaderMaterial.new()
					sweat_material.shader = sweat_shader
					sweat_material.set_shader_parameter("albedo_color", Color(0.96, 0.86, 0.80, 1.0))
					sweat_material.set_shader_parameter("sweat_intensity", 0.0)
					sweat_material.set_shader_parameter("base_roughness", 0.60)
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

func _setup_mirror() -> void:
	# Gold gilded mirror frame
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
	
	# Boutique reflection mirror with SubViewport & reflected camera
	var vp := SubViewport.new()
	vp.size = Vector2i(1024, 1024)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = false
	root.add_child(vp)
	
	var rcam := Camera3D.new()
	rcam.fov = main_cam.fov
	rcam.current = true
	vp.add_child(rcam)
	
	mirror = MeshInstance3D.new()
	var qm := QuadMesh.new()
	qm.size = Vector2(1.9, 2.3)
	mirror.mesh = qm
	mirror.position = Vector3(0.0, 1.30, -1.6)
	
	var m_mat := StandardMaterial3D.new()
	m_mat.shading_mode = StandardMaterial3D.SHADING_MODE_UNSHADED
	m_mat.albedo_texture = vp.get_texture()
	mirror.material_override = m_mat
	root.add_child(mirror)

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
	
	# 1. Subtle natural idle swaying & breathing on Nancy
	if nancy_inst:
		var skel = nancy_inst.get_node_or_null("Nancy_Rig/Skeleton3D") as Skeleton3D
		if skel:
			var spine_idx = skel.find_bone("spine_01")
			if spine_idx >= 0:
				var sway = sin(t * 2.5) * 0.03
				skel.set_bone_pose_rotation(spine_idx, Quaternion(Vector3.UP, sway))
			var head_idx = skel.find_bone("head")
			if head_idx >= 0:
				var nod = sin(t * 1.8) * 0.04
				skel.set_bone_pose_rotation(head_idx, Quaternion(Vector3.RIGHT, nod))

	# 2. Dynamic Perspiration Sheen builds up
	if sweat_material:
		sweat_intensity = clampf((t - 0.5) / 2.5, 0.0, 0.95)
		sweat_material.set_shader_parameter("sweat_intensity", sweat_intensity)
	
	# 3. Dynamic Mud Splattering projects onto clothes
	if mud_decal:
		var mud = clampf((t - 1.2) / 2.0, 0.0, 0.95)
		mud_decal.albedo_mix = mud
	
	# 4. Update Planar Mirror Reflection Camera
	var m_pos = mirror.global_position
	var p_pos = main_cam.global_position
	var dz = p_pos.z - m_pos.z
	var rcam = mirror.get_parent().get_node("SubViewport/Camera3D") as Camera3D
	if rcam:
		rcam.global_position = Vector3(p_pos.x, p_pos.y, m_pos.z - dz)
		var look_target = nancy_inst.global_position + Vector3(0.0, 1.25, 0.0)
		rcam.look_at(look_target, Vector3.UP)
	
	# 5. Cinematic Camera Orbit
	var cam_angle = 0.30 + sin(t * 0.8) * 0.40
	var cam_dist = 2.3
	main_cam.position.x = sin(cam_angle) * cam_dist
	main_cam.position.z = cos(cam_angle) * cam_dist - 0.5
	main_cam.position.y = 1.42 + sin(t * 0.5) * 0.08
	main_cam.look_at(Vector3(0.0, 1.20, -1.2), Vector3.UP)
	
	# Save frame periodically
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