extends SceneTree
## Verification of the _fix_leaf_alpha change, through the REAL build path.
## Renders shot 01's camera from main.tscn (so the material comes from
## world_builder._fix_leaf_alpha, not from a probe override) and prints the leaf
## material's settings as built, plus the foliage dark-pixel metric.

const YAW := 2.36
const POS := Vector2(197.0, -143.0)


func _initialize() -> void:
	var vp := SubViewport.new()
	vp.size = Vector2i(1920, 1080)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	var main: Node3D = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	vp.add_child(main)
	for i in 30:
		await process_frame

	var p: Player = main.player
	p.global_position = Vector3(POS.x, 0.2, POS.y)
	if p.rig:
		p.rig.global_position = p.global_position
		p.rig.rotation.y = YAW + PI
	p.yaw = YAW
	p.pitch = -0.02
	p.snap_camera()
	for i in 20:
		await process_frame

	# Report the material as the builder produced it.
	var forest: Node = _find(main.world, "Forest")
	var seen := {}
	var reported := 0
	for c in forest.get_children():
		if not (c is MultiMeshInstance3D):
			continue
		var mm: Mesh = (c as MultiMeshInstance3D).multimesh.mesh
		if seen.has(mm.get_instance_id()):
			continue
		seen[mm.get_instance_id()] = true
		for si in mm.get_surface_count():
			var sm := mm.surface_get_material(si) as StandardMaterial3D
			if sm and sm.albedo_texture and sm.albedo_texture.resource_path.contains("foliage"):
				print("leaf %-32s tr=%d cut=%.2f cull=%d backlight=%s diffuse=%d"
						% [sm.albedo_texture.resource_path.get_file(), sm.transparency,
						sm.alpha_scissor_threshold, sm.cull_mode, sm.backlight_enabled,
						sm.diffuse_mode])
				reported += 1
	print("leaf materials reported: %d" % reported)

	await RenderingServer.frame_post_draw
	var img: Image = vp.get_texture().get_image()
	img.save_png(ProjectSettings.globalize_path("res://shots/trees/verify_01.png"))
	print("verify_01 %s" % _stats(img))
	print("DONE")
	quit(0)


func _stats(img: Image) -> String:
	var n := 0
	var s := 0.0
	var dark := 0
	for y in range(250, 950, 3):
		for x in range(700, 1800, 3):
			var px := img.get_pixel(x, y)
			var l := 0.2126 * px.r + 0.7152 * px.g + 0.0722 * px.b
			if l > 0.55:
				continue
			if px.b > px.g:
				continue
			n += 1
			s += l
			if l < 0.12:
				dark += 1
	if n == 0:
		return "no foliage pixels"
	return "foliagePx=%d meanLum=%.3f dark=%.0f%%" % [n, s / n, 100.0 * dark / n]


func _find(n: Node, want: String) -> Node:
	for c in n.get_children():
		if String(c.name) == want:
			return c
		var r := _find(c, want)
		if r:
			return r
	return null