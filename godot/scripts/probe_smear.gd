extends SceneTree
## Are the soft dark streaks across the ground screen-space effects?
##
## Every street frame has 2-5 m irregular dark smudges lying on the pavement and
## lawns. They are not in the atlas (they survive an 8 m atlas blur) and they
## are not shadow (turning the sun's shadow off barely moves them). That leaves
## SSAO/SSIL, which screen-space effects produce exactly this look when the
## surface they run on is one flat plane with no geometry to occlude: the
## effect has nothing real to find, so it amplifies the depth-buffer noise.
##
## Renders the same pose with them on, off, and with the detail bands off, so
## the smudge's owner is a picture and not an argument.
##
## Run windowed (Vulkan).

const OUT := "res://shots/smear"


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	for i in 70:
		await process_frame
	var hud := main.get("hud") as CanvasLayer
	if hud:
		hud.visible = false
	var p: Player = main.get("player") as Player
	p.global_position = Vector3(197.0, 0.2, -143.0)
	if p.rig:
		p.rig.global_position = p.global_position
		p.rig.rotation.y = 2.36 + PI
		p.rig.visible = false
	p.yaw = 2.36
	p.pitch = -0.02
	p.snap_camera()

	var we: WorldEnvironment = main.get("env_node") as WorldEnvironment
	var env := we.environment
	var ground: MeshInstance3D = main.find_child("Ground", true, false) as MeshInstance3D
	var mat := ground.material_override as ShaderMaterial

	await _snap("0_all")

	env.ssao_enabled = false
	env.ssil_enabled = false
	await _snap("1_no_ssao_ssil")
	env.ssao_enabled = true
	env.ssil_enabled = true

	var flat := mat.duplicate() as ShaderMaterial
	flat.set_shader_parameter("detail_strength", 0.0)
	ground.material_override = flat
	await _snap("2_no_detail_tex")
	ground.material_override = mat

	# Keep the detail texture but neutralise its three bands by using the value
	# the shader reads: point the sampler at a 1x1 mid-grey so every band is 0.5.
	var grey := Image.create(1, 1, false, Image.FORMAT_RGB8)
	grey.fill(Color(0.5, 0.5, 0.5))
	var gt := ImageTexture.create_from_image(grey)
	flat = mat.duplicate() as ShaderMaterial
	flat.set_shader_parameter("detail_tex", gt)
	ground.material_override = flat
	await _snap("3_flat_detail")
	quit(0)


func _snap(tag: String) -> void:
	for i in 8:
		await process_frame
	await RenderingServer.frame_post_draw
	var img: Image = root.get_texture().get_image()
	img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
	print("SHOT %s" % tag)