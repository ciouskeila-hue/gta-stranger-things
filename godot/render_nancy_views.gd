extends SceneTree
## Renders Nancy from multiple angles for verification.

var frames: int = 0
var cam: Camera3D
var views: Array = [
	{"name": "01_face_front", "pos": Vector3(0.0, 1.44, 0.42), "look": Vector3(0.0, 1.40, 0.0), "fov": 32.0},
	{"name": "02_face_3q", "pos": Vector3(0.26, 1.45, 0.36), "look": Vector3(0.0, 1.39, 0.0), "fov": 32.0},
	{"name": "03_face_side", "pos": Vector3(0.48, 1.44, 0.06), "look": Vector3(0.0, 1.40, 0.0), "fov": 32.0},
	{"name": "04_body_front", "pos": Vector3(0.0, 1.05, 2.05), "look": Vector3(0.0, 0.86, 0.0), "fov": 42.0},
	{"name": "05_body_3q", "pos": Vector3(1.35, 1.20, 1.55), "look": Vector3(0.0, 0.88, 0.0), "fov": 42.0},
	{"name": "06_body_side", "pos": Vector3(2.05, 1.05, 0.0), "look": Vector3(0.0, 0.88, 0.0), "fov": 42.0},
	{"name": "07_eyes_close", "pos": Vector3(0.0, 1.42, 0.26), "look": Vector3(0.0, 1.40, 0.0), "fov": 16.0},
]
var out_dir := "C:/Users/pc/Desktop/GTA_Overhaul_Verification_Screenshots/Nancy_Verify"

func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(out_dir)

	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.30, 0.32, 0.36)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.92, 0.92, 0.95)
	env.ambient_light_energy = 1.0
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.ssao_enabled = true
	var we := WorldEnvironment.new()
	we.environment = env
	root.add_child(we)

	var key := DirectionalLight3D.new()
	key.position = Vector3(1.1, 2.6, 2.0)
	key.look_at(Vector3(0, 1.3, 0), Vector3.UP)
	key.light_energy = 1.6
	key.light_color = Color(1.0, 0.97, 0.93)
	key.shadow_enabled = true
	root.add_child(key)

	var fill := DirectionalLight3D.new()
	fill.position = Vector3(-1.6, 1.6, 1.6)
	fill.look_at(Vector3(0, 1.3, 0), Vector3.UP)
	fill.light_energy = 0.55
	fill.light_color = Color(0.80, 0.86, 1.0)
	root.add_child(fill)

	var rim := DirectionalLight3D.new()
	rim.position = Vector3(-0.4, 2.0, -1.8)
	rim.look_at(Vector3(0, 1.4, 0), Vector3.UP)
	rim.light_energy = 0.7
	rim.light_color = Color(0.95, 0.93, 1.0)
	root.add_child(rim)

	var nancy = (load("res://assets/people/nancy.glb") as PackedScene).instantiate()
	nancy.position = Vector3.ZERO
	root.add_child(nancy)

	# normalize materials
	var skel := nancy.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	for c in skel.get_children():
		if c is MeshInstance3D:
			var mat = c.get_active_material(0)
			if mat is StandardMaterial3D:
				var m := mat.duplicate() as StandardMaterial3D
				m.transparency = BaseMaterial3D.TRANSPARENCY_DISABLED
				m.cull_mode = BaseMaterial3D.CULL_BACK
				m.roughness = clampf(m.roughness, 0.35, 0.9)
				c.set_surface_override_material(0, m)

	cam = Camera3D.new()
	cam.current = true
	root.add_child(cam)

func _process(_d: float) -> bool:
	frames += 1
	if frames < 3:
		return false
	var idx := frames - 3
	if idx < views.size():
		var v = views[idx]
		cam.position = v["pos"]
		cam.fov = v["fov"]
		cam.look_at(v["look"], Vector3.UP)
		cam.force_update_transform()
		return false
	# render phase: one view per few frames
	var rend_idx := frames - 3 - views.size()
	var vi: int = rend_idx / 4
	if vi >= views.size():
		print("ALL VIEWS RENDERED")
		quit(0)
		return true
	if rend_idx % 4 == 3:
		var v = views[vi]
		var img := root.get_texture().get_image()
		if img:
			img.save_png("%s/%s.png" % [out_dir, v["name"]])
			print("SAVED ", v["name"])
	elif rend_idx % 4 == 0:
		var v = views[vi]
		cam.position = v["pos"]
		cam.fov = v["fov"]
		cam.look_at(v["look"], Vector3.UP)
		cam.force_update_transform()
	return false