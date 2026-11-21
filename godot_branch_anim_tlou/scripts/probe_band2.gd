extends SceneTree
## Is the striped band on the ground shader itself, or on something laid on top?
##
## The blocks frame shows a red/white/blue band lying across the lawn at 20-35 m.
## The atlas at that spot is plain green, so the band is either a glyph the
## ground shader is magnifying or one of the decals laid on the ground (water
## quads, props, hedges). This renders the pose three ways: everything, ground
## only, ground with the atlas forced to a flat blur, which separates the three
## possibilities definitively.
##
## Run windowed (Vulkan).

const OUT := "res://shots/band2"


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
	p.global_position = Vector3(281.0, 0.2, -139.0)
	if p.rig:
		p.rig.global_position = p.global_position
		p.rig.rotation.y = -3.14 + PI
		p.rig.visible = false
	p.yaw = -3.14
	p.pitch = -0.02
	p.snap_camera()

	await _snap("0_all")

	# Hide every direct child of the world root except the ground.
	var world_root: Node = main.find_child("Ground", true, false).get_parent()
	var ground: Node = main.find_child("Ground", true, false)
	for c in world_root.get_children():
		if c != ground:
			c.visible = false
	await _snap("1_ground_only")

	# Same, but with the atlas low-pass driven to a 512-texel blur: any pattern
	# that survives this is NOT coming from the atlas colour.
	var mat := (ground as MeshInstance3D).material_override as ShaderMaterial
	var flat := mat.duplicate() as ShaderMaterial
	(ground as MeshInstance3D).material_override = flat
	flat.set_shader_parameter("albedo_lod", 6.0)
	for v in [8.0]:
		flat.set_shader_parameter("albedo_lod", v)
	for i in 10:
		await process_frame
	await _snap("2_atlas_heavily_blurred")

	# And with the micro layer fully off, to see whether the band is height.
	flat.set_shader_parameter("albedo_lod", 0.0)
	flat.set_shader_parameter("micro_albedo", 0.0)
	flat.set_shader_parameter("micro_bump", 0.0)
	for i in 10:
		await process_frame
	await _snap("3_no_micro")

	flat.set_shader_parameter("albedo_lod", 1.0)
	for i in 10:
		await process_frame
	await _snap("4_micro_off_apart")
	quit(0)


func _snap(tag: String) -> void:
	for i in 6:
		await process_frame
	await RenderingServer.frame_post_draw
	var img: Image = root.get_texture().get_image()
	img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
	print("SHOT %s" % tag)