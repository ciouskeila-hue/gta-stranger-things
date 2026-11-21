extends SceneTree
## Renders the town once per layer group so a visual artifact can be attributed
## to the thing that draws it. Also prints the instance counts per group.

const OUT := "res://shots/layers"


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(960, 540)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)

	var wb: Node3D = WorldBuilder.new()
	wb.ground_texture = load("res://assets/world/hawkins_world.png")
	wb.tree_fir = load("res://assets/trees/fir_tree.glb")
	wb.tree_broad = load("res://assets/trees/tree_broad.glb")
	vp.add_child(wb)
	await process_frame
	await process_frame

	for c in wb.get_children():
		print("%s : %s" % [c.name, c.get_class()])

	var we := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.5, 0.58, 0.66)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.9, 0.92, 0.95)
	e.ambient_light_energy = 1.5
	we.environment = e
	vp.add_child(we)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-48, 40, 0)
	sun.light_energy = 1.5
	vp.add_child(sun)

	var cam := Camera3D.new()
	cam.fov = 50
	vp.add_child(cam)
	# Eye level on the road that showed the rings, looking down at the ground.
	cam.look_at_from_position(Vector3(-96, 6.0, -86), Vector3(-96, 0, -108), Vector3.UP)

	var groups := []
	for c in wb.get_children():
		if c is Node3D and not (c is Camera3D):
			groups.append(c)

	await _shot(vp, "00_all")
	for g in groups:
		for other in groups:
			other.visible = (other == g)
		await _shot(vp, "only_" + String(g.name))
	for g in groups:
		g.visible = true
	print("done")
	quit()


func _shot(vp: SubViewport, tag: String) -> void:
	for i in 4:
		await process_frame
	await RenderingServer.frame_post_draw
	var img := vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
		print("saved " + tag)