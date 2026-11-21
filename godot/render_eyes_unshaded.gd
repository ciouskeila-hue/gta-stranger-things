extends SceneTree

func _initialize() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.2, 0.2, 0.25)
	var we := WorldEnvironment.new()
	we.environment = env
	root.add_child(we)

	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	root.add_child(inst)

	# Hide everything except eyes
	for c in inst.get_node("Nancy_Rig/Skeleton3D").get_children():
		if c is MeshInstance3D and c.name != "Nancy_Eyes":
			c.visible = false

	var eyes = inst.find_child("Nancy_Eyes", true, false) as MeshInstance3D
	var mat = eyes.get_active_material(0) as StandardMaterial3D
	var m = mat.duplicate() as StandardMaterial3D
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	eyes.set_surface_override_material(0, m)

	var cam := Camera3D.new()
	cam.position = Vector3(0, 1.22, 0.20)
	cam.look_at(Vector3(0, 1.22, 0), Vector3.UP)
	cam.fov = 18.0
	cam.current = true
	root.add_child(cam)

var f := 0
func _process(_d: float) -> bool:
	f += 1
	if f == 5:
		var img = root.get_texture().get_image()
		if img:
			var save_path = "C:/Users/pc/Desktop/GTA_Overhaul_Verification_Screenshots/Nancy_Verify/nancy_eyes_unshaded.png"
			img.save_png(save_path)
			print("UNSHADED EYES SAVED: ", save_path)
		quit(0)
		return true
	return false