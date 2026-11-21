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

	var gltf := GLTFDocument.new()
	var state := GLTFState.new()
	gltf.append_from_file("res://assets/people/nancy.glb", state)
	var nancy = gltf.generate_scene(state)
	root.add_child(nancy)

	var skel := nancy.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	for c in skel.get_children():
		if c is MeshInstance3D:
			c.skeleton = NodePath("")
			c.skin = null

	var cam := Camera3D.new()
	root.add_child(cam)
	cam.position = Vector3(0.0, 0.1, 1.8)
	cam.look_at(Vector3(0.0, 0.0, 0.0), Vector3.UP)
	cam.current = true

	var light := DirectionalLight3D.new()
	root.add_child(light)
	light.position = Vector3(1.2, 2.5, 2.0)
	light.look_at(Vector3(0.0, 0.0, 0.0), Vector3.UP)

	for i in 6:
		await RenderingServer.frame_post_draw

	var tex := root.get_texture()
	if tex:
		var img := tex.get_image()
		if img and not img.is_empty():
			img.save_png(OUT + "/check_unskinned_fresh.png")
			print("WROTE check_unskinned_fresh.png")
	quit(0)
