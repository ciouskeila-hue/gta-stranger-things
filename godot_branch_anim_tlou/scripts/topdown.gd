extends SceneTree
## Orthographic top-down render of the built town, so the geometry can be laid
## next to the map art and checked for alignment (position, scale and texture
## orientation all show up at once).

const OUT := "res://shots/topdown.png"


func _initialize() -> void:
	var vp := SubViewport.new()
	vp.size = Vector2i(1344, 768)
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

	var cam := Camera3D.new()
	cam.projection = Camera3D.PROJECTION_ORTHOGONAL
	cam.size = 672.0
	vp.add_child(cam)
	# Straight down with world -Z as the screen's up, so the render has the same
	# orientation as the map art (whose y axis runs south, i.e. scene +Z).
	cam.look_at_from_position(Vector3(0, 400, 0), Vector3(0, 0, 0), Vector3(0, 0, -1))

	var we := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.06, 0.07, 0.08)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.8, 0.85, 0.9)
	e.ambient_light_energy = 2.2
	we.environment = e
	vp.add_child(we)

	for i in 8:
		await process_frame
	await RenderingServer.frame_post_draw
	var img := vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT))
		print("saved %s" % OUT)
	else:
		print("render failed")
	quit()