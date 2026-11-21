extends SceneTree
## Top-down and eye-level shots at the spawn corner, with the ground shader
## bypassed, to separate two complaints that look identical in a frame:
##
##   (a) the ground shader's detail bands + normal map make the flat-mapped art
##       look like blotches of paint (the 2-3 m black/green/white patches), and
##   (b) the 2D map's hedge/fence glyphs are drawn into the atlas and a camera
##       1.25 m off the floor magnifies one 12 cm texel into a 20 px chevron.
##
## Writes four frames: art only, art + detail, art + normal, and the normal map
## on its own, so the difference is a picture and not an argument.
##
## Run windowed (Vulkan); --headless draws nothing.

const OUT := "res://shots/ground"
var _log: FileAccess


func _say(s: String) -> void:
	print(s)
	if _log:
		_log.store_line(s)
		_log.flush()


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	_log = FileAccess.open(ProjectSettings.globalize_path(OUT.path_join("log.txt")),
			FileAccess.WRITE)
	_say("START")
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	for i in 70:
		await process_frame
	_say("READY")

	var hud := main.get("hud") as CanvasLayer
	if hud:
		hud.visible = false
	var cam: Camera3D = main.get("camera") as Camera3D
	var ground: MeshInstance3D = main.find_child("Ground", true, false) as MeshInstance3D
	var mat := ground.material_override as ShaderMaterial
	_say("ground mat %s" % [mat])
	if mat == null:
		_say("NO SHADER MATERIAL")
		quit(1)
		return

	# Eye-level pose at the spawn street: the frame the user is looking at.
	var p: Player = main.get("player") as Player
	p.global_position = Vector3(-223.0, 0.2, 101.0)
	if p.rig:
		p.rig.global_position = p.global_position
		p.rig.rotation.y = PI
	p.yaw = 0.0
	p.pitch = -0.02
	p.snap_camera()
	for i in 10:
		await process_frame
	await _snap(cam, "a_shader")

	# Detail bands off: only the art and the normal map survive.
	var d := mat.duplicate() as ShaderMaterial
	d.set_shader_parameter("detail_strength", 0.0)
	# Also neutralise the multiply the shader hard-codes; detail_strength is not
	# actually read in the fragment stage, so the bands have to be flattened by
	# pointing the sampler at the art itself.
	d.set_shader_parameter("detail_tex", null)
	d.set_shader_parameter("normal_strength", 0.0)
	ground.material_override = d
	for i in 6:
		await process_frame
	await _snap(cam, "b_nodetail_nonormal")

	# Art only, straight StandardMaterial3D, no shader at all.
	var plain := StandardMaterial3D.new()
	plain.albedo_texture = load("res://assets/world/hawkins_world.png")
	plain.roughness = 1.0
	plain.metallic = 0.0
	plain.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS_ANISOTROPIC
	ground.material_override = plain
	for i in 6:
		await process_frame
	await _snap(cam, "c_art_only")

	# And the same three from above, at 30 m, where a texel is small.
	ground.material_override = mat
	var top := Camera3D.new()
	top.fov = 55.0
	top.far = 2000.0
	root.add_child(top)
	top.current = true
	for label in ["d_top_shader", "e_top_detail_off"]:
		if label == "e_top_detail_off":
			ground.material_override = d
		top.global_position = Vector3(-223.0, 30.0, 101.0)
		top.look_at(Vector3(-223.0, 0.0, 101.0), Vector3.FORWARD)
		for i in 8:
			await process_frame
		var img: Image = root.get_texture().get_image()
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(label + ".png")))
		_say("SHOT %s" % label)

	_say("DONE")
	quit(0)


func _snap(cam: Camera3D, tag: String) -> void:
	cam.current = true
	for i in 6:
		await process_frame
	await RenderingServer.frame_post_draw
	var img: Image = root.get_texture().get_image()
	img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
	_say("SHOT %s %d x %d" % [tag, img.get_width(), img.get_height()])