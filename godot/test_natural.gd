extends SceneTree

var frames = 0
var nancy
var cam

func _initialize() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.2, 0.22, 0.26)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.9, 0.9, 0.9)
	var we := WorldEnvironment.new()
	we.environment = env
	root.add_child(we)

	var light := DirectionalLight3D.new()
	root.add_child(light)
	light.position = Vector3(1, 2, 2)
	light.look_at(Vector3(0, 1, 0), Vector3.UP)

	nancy = (load("res://assets/people/nancy.glb") as PackedScene).instantiate()
	root.add_child(nancy)

	cam = Camera3D.new()
	root.add_child(cam)
	cam.position = Vector3(0, 1.0, 1.8)
	cam.look_at(Vector3(0, 0.9, 0), Vector3.UP)
	cam.current = true

func _process(d: float) -> bool:
	frames += 1
	if frames == 5:
		var img = root.get_texture().get_image()
		if img:
			img.save_png("C:/Users/pc/Desktop/GTA_Overhaul_Verification_Screenshots/Nancy_Verify/test_natural_pose.png")
			print("Saved test_natural_pose.png")
		quit(0)
		return true
	return false
