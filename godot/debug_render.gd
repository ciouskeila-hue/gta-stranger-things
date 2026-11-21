extends SceneTree

func _initialize() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.2, 0.2, 0.25)
	var we := WorldEnvironment.new()
	we.environment = env
	root.add_child(we)

	var sun := DirectionalLight3D.new()
	sun.position = Vector3(1, 2, 2)
	sun.look_at(Vector3.ZERO, Vector3.UP)
	root.add_child(sun)

	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	root.add_child(inst)

	var cam := Camera3D.new()
	cam.position = Vector3(0, 1.2, 1.0)
	cam.look_at(Vector3(0, 1.2, 0), Vector3.UP)
	cam.current = true
	root.add_child(cam)

	print("Scene configured, waiting for frames...")

var f := 0
func _process(_d: float) -> bool:
	f += 1
	if f == 5:
		var img = root.get_texture().get_image()
		if img:
			var non_bg := 0
			var bg_col = Color(0.2, 0.2, 0.25)
			for y in range(0, img.get_height(), 10):
				for x in range(0, img.get_width(), 10):
					var c = img.get_pixel(x, y)
					if abs(c.r - bg_col.r) > 0.05 or abs(c.g - bg_col.g) > 0.05:
						non_bg += 1
			print("Frame 5 captured: non_bg samples = ", non_bg, " / ", (img.get_width()/10)*(img.get_height()/10))
			img.save_png("C:/Users/pc/Desktop/GTA_Overhaul_Verification_Screenshots/Nancy_Verify/debug_sample.png")
		quit(0)
		return true
	return false