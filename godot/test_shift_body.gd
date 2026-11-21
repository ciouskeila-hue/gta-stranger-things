extends SceneTree

const OUT := "C:/Users/pc/Desktop/GTA_Overhaul_Verification_Screenshots/Nancy_Verify"

func _initialize() -> void:
	_run()

func _run() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.25, 0.28, 0.32)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.9, 0.9, 0.9)
	var we := WorldEnvironment.new()
	we.environment = env
	root.add_child(we)

	var nancy = (load("res://assets/people/nancy.glb") as PackedScene).instantiate()
	root.add_child(nancy)

	var skel := nancy.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	var body := skel.get_node("Nancy_Body") as MeshInstance3D
	var eyes := skel.get_node("Nancy_Eyes") as MeshInstance3D

	# Try shifting body and eyes down, OR shifting clothes up
	# Let's test offset = -0.333 (the exact offset added to eyes!)
	body.position.y -= 0.333
	eyes.position.y -= 0.333

	var cam := Camera3D.new()
	root.add_child(cam)
	cam.position = Vector3(0.0, 0.9, 1.8)
	cam.look_at(Vector3(0.0, 0.7, 0.0), Vector3.UP)
	cam.current = true

	var light := DirectionalLight3D.new()
	root.add_child(light)
	light.position = Vector3(1.2, 2.5, 2.0)
	light.look_at(Vector3(0.0, 0.7, 0.0), Vector3.UP)

	for i in 6:
		await RenderingServer.frame_post_draw

	var tex := root.get_texture()
	if tex:
		var img := tex.get_image()
		if img and not img.is_empty():
			img.save_png(OUT + "/check_shifted_body.png")
			print("WROTE check_shifted_body.png")
	quit(0)
