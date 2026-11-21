extends SceneTree

var frames: int = 0
var cam: Camera3D
var views: Array = [
	{"name": "01_face_front", "pos": Vector3(0.0, 0.70, 0.42), "look": Vector3(0.0, 0.69, 0.0), "fov": 26.0},
	{"name": "02_face_3q", "pos": Vector3(0.22, 0.71, 0.36), "look": Vector3(0.0, 0.69, 0.0), "fov": 26.0},
	{"name": "03_face_side", "pos": Vector3(0.42, 0.70, 0.04), "look": Vector3(0.0, 0.69, 0.0), "fov": 26.0},
	{"name": "04_body_front", "pos": Vector3(0.0, 0.50, 1.85), "look": Vector3(0.0, 0.45, 0.0), "fov": 38.0},
]
var out_dir := "C:/Users/pc/Desktop/GTA_Overhaul_Verification_Screenshots/Nancy_Verify"

func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(out_dir)

	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.22, 0.24, 0.28)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.92, 0.92, 0.95)
	env.ambient_light_energy = 0.95
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	var we := WorldEnvironment.new()
	we.environment = env
	root.add_child(we)

	var key := DirectionalLight3D.new()
	key.position = Vector3(1.2, 1.8, 1.8)
	key.look_at(Vector3(0, 0.7, 0), Vector3.UP)
	key.light_energy = 1.45
	key.light_color = Color(1.0, 0.98, 0.95)
	key.shadow_enabled = true
	root.add_child(key)

	var fill := DirectionalLight3D.new()
	fill.position = Vector3(-1.5, 1.2, 1.5)
	fill.look_at(Vector3(0, 0.7, 0), Vector3.UP)
	fill.light_energy = 0.5
	fill.light_color = Color(0.85, 0.88, 1.0)
	root.add_child(fill)

	var nancy = (load("res://assets/people/nancy.glb") as PackedScene).instantiate()
	nancy.position = Vector3.ZERO
	root.add_child(nancy)

	var skel := nancy.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	for c in skel.get_children():
		if c is MeshInstance3D:
			var mat = c.get_active_material(0)
			if mat is StandardMaterial3D:
				var m := mat.duplicate() as StandardMaterial3D
				m.transparency = BaseMaterial3D.TRANSPARENCY_DISABLED
				m.cull_mode = BaseMaterial3D.CULL_BACK
				c.set_surface_override_material(0, m)

	cam = Camera3D.new()
	cam.current = true
	root.add_child(cam)

func _process(_d: float) -> bool:
	frames += 1
	var vi: int = frames / 4
	if vi >= views.size():
		print("ALL VIEWS RENDERED")
		quit(0)
		return true
	var v = views[vi]
	if frames % 4 == 0:
		cam.position = v["pos"]
		cam.fov = v["fov"]
		cam.look_at(v["look"], Vector3.UP)
		cam.force_update_transform()
	elif frames % 4 == 3:
		var img := root.get_texture().get_image()
		if img:
			img.save_png("%s/%s.png" % [out_dir, v["name"]])
			print("SAVED ", v["name"])
	return false