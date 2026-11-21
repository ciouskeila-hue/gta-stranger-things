extends SceneTree
## Why is a hedge row a black band from the street?
##
## The spawn frame has a hedge on the left: lit green top, and below it a band
## at luminance 0.03 - near black - against a pavement at 0.6. Either the long
## wall faces are unlit (bad normal / back-face / shadow), or that black band is
## the hedge's shadow on the ground. This separates the two by hiding the hedge
## meshes and re-measuring the same pixels, and prints the sun's direction so
## the shading can be checked against it.
##
## Run windowed (Vulkan).

const OUT := "res://shots/hedge"


func _mean(img: Image, r: Rect2i) -> float:
	var acc := 0.0
	var n := 0
	for y in range(r.position.y, r.position.y + r.size.y, 2):
		for x in range(r.position.x, r.position.x + r.size.x, 2):
			var c := img.get_pixel(x, y)
			acc += c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
			n += 1
	return acc / float(max(n, 1))


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	for i in 70:
		await process_frame
	var hud := main.get("hud") as CanvasLayer
	if hud:
		hud.visible = false
	var sun: DirectionalLight3D = main.get("sun") as DirectionalLight3D
	print("sun dir %s  energy %.2f  shadow %s" % [sun.global_transform.basis.z, sun.light_energy, sun.shadow_enabled])
	var p: Player = main.get("player") as Player
	p.global_position = Vector3(-223.0, 0.2, 101.0)
	if p.rig:
		p.rig.global_position = p.global_position
		p.rig.rotation.y = PI
		p.rig.visible = false
	p.yaw = 0.0
	p.pitch = -0.02
	p.snap_camera()

	var band := Rect2i(60, 520, 400, 60)
	await _frame()
	var img: Image = root.get_texture().get_image()
	img.save_png(ProjectSettings.globalize_path(OUT.path_join("0_all.png")))
	print("all      band mean %.3f" % _mean(img, band))

	# Shadows off, hedges still there: separates "the hedge's own wall is black"
	# from "the hedge's shadow is black". A wall facing away from the sun still
	# receives sky ambient; a cast shadow on the pavement should not be able to
	# reach luminance 0.03 under 0.50 ambient.
	sun.shadow_enabled = false
	await _frame()
	img = root.get_texture().get_image()
	img.save_png(ProjectSettings.globalize_path(OUT.path_join("2_noshadow.png")))
	print("noshadow band mean %.3f" % _mean(img, band))
	sun.shadow_enabled = true

	# Collect the hedge instances by name.
	var hedges: Array[Node] = []
	var stack: Array[Node] = [main]
	while stack.size() > 0:
		var n: Node = stack.pop_back()
		if String(n.name).begins_with("Hedge"):
			hedges.append(n)
		for c in n.get_children():
			stack.append(c)
	print("hedge nodes: %d" % hedges.size())
	for h in hedges:
		h.visible = false
	await _frame()
	img = root.get_texture().get_image()
	img.save_png(ProjectSettings.globalize_path(OUT.path_join("1_hidden.png")))
	print("hidden   band mean %.3f" % _mean(img, band))
	quit(0)


func _frame() -> void:
	for i in 8:
		await process_frame
	await RenderingServer.frame_post_draw