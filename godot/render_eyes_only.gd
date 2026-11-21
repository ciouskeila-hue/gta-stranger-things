extends SceneTree

func _initialize() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.2, 0.2, 0.25)
	var we := WorldEnvironment.new()
	we.environment = env
	root.add_child(we)

	var sun := DirectionalLight3D.new()
	sun.position = Vector3(0, 1.25, 2)
	sun.look_at(Vector3(0, 1.22, 0), Vector3.UP)
	sun.light_energy = 1.0
	root.add_child(sun)

	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	root.add_child(inst)

	# Hide Nancy_Body, Nancy_Sweater, Nancy_Pants, Nancy_Hair, Nancy_Shoes
	# SHOW ONLY Nancy_Eyes!
	var body = inst.find_child("Nancy_Body", true, false) as MeshInstance3D
	if body: body.visible = false
	var hair = inst.find_child("Nancy_Hair", true, false) as MeshInstance3D
	if hair: hair.visible = false
	var sw = inst.find_child("Nancy_Sweater", true, false) as MeshInstance3D
	if sw: sw.visible = false
	var pa = inst.find_child("Nancy_Pants", true, false) as MeshInstance3D
	if pa: pa.visible = false
	var sh = inst.find_child("Nancy_Shoes", true, false) as MeshInstance3D
	if sh: sh.visible = false

	var cam := Camera3D.new()
	cam.position = Vector3(0, 1.22, 0.35)
	cam.look_at(Vector3(0, 1.22, 0), Vector3.UP)
	cam.fov = 22.0
	cam.current = true
	root.add_child(cam)

var f := 0
func _process(_d: float) -> bool:
	f += 1
	if f == 5:
		var img = root.get_texture().get_image()
		if img:
			var save_path = "C:/Users/pc/Desktop/GTA_Overhaul_Verification_Screenshots/Nancy_Verify/nancy_eyes_only.png"
			img.save_png(save_path)
			print("EYES ONLY SAVED: ", save_path)
		quit(0)
		return true
	return false