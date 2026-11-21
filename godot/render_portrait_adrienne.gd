extends SceneTree

func _initialize() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.24, 0.26, 0.30)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.92, 0.92, 0.95)
	env.ambient_light_energy = 0.95
	var we := WorldEnvironment.new()
	we.environment = env
	root.add_child(we)

	var sun := DirectionalLight3D.new()
	sun.position = Vector3(1.2, 2.0, 1.8)
	sun.look_at(Vector3(0, 0.85, 0), Vector3.UP)
	sun.light_energy = 1.45
	sun.shadow_enabled = true
	root.add_child(sun)

	var fill := DirectionalLight3D.new()
	fill.position = Vector3(-1.5, 1.2, 1.5)
	fill.look_at(Vector3(0, 0.85, 0), Vector3.UP)
	fill.light_energy = 0.5
	root.add_child(fill)

	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	root.add_child(inst)

	var skel := inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	for c in skel.get_children():
		if c is MeshInstance3D:
			var mat = c.get_active_material(0)
			if mat is StandardMaterial3D:
				var m := mat.duplicate() as StandardMaterial3D
				m.transparency = BaseMaterial3D.TRANSPARENCY_DISABLED
				m.cull_mode = BaseMaterial3D.CULL_BACK
				c.set_surface_override_material(0, m)

	var cam := Camera3D.new()
	# Focus closely on Nancy's face at Y=0.86m
	cam.position = Vector3(0, 0.86, 0.42)
	cam.look_at(Vector3(0, 0.86, 0), Vector3.UP)
	cam.fov = 28.0
	cam.current = true
	root.add_child(cam)

var f := 0
func _process(_d: float) -> bool:
	f += 1
	if f == 5:
		var img = root.get_texture().get_image()
		if img:
			var save_path = "C:/Users/pc/Desktop/GTA_Overhaul_Verification_Screenshots/Nancy_Verify/nancy_adrienne_portrait.png"
			img.save_png(save_path)
			print("PORTRAIT SAVED: ", save_path)
		quit(0)
		return true
	return false