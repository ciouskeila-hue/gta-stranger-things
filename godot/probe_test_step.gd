extends SceneTree

func _initialize() -> void:
	print("Step 1: creating viewport")
	var vp := SubViewport.new()
	vp.size = Vector2i(640, 360)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	get_root().add_child(vp)
	await process_frame
	print("Step 2: build mike")
	var rig_script = load("res://scripts/rig.gd") as GDScript
	var mike = rig_script.new()
	mike.build("mike")
	vp.add_child(mike)
	await process_frame
	print("Step 3: animate mike")
	mike.animate(0.016, 0.0, false)
	await process_frame
	print("Step 4: render frame")
	await RenderingServer.frame_post_draw
	var img = vp.get_texture().get_image()
	print("Step 5: image captured: ", img != null)
	quit()
