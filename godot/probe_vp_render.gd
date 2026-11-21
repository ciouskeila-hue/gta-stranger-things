extends SceneTree

func _initialize() -> void:
	var vp := SubViewport.new()
	vp.size = Vector2i(512, 512)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	root.add_child(vp)
	
	var cam := Camera3D.new()
	cam.position = Vector3(0, 1.2, 2.0)
	cam.current = true
	vp.add_child(cam)
	
	var box := MeshInstance3D.new()
	box.mesh = BoxMesh.new()
	box.position = Vector3(0, 1.2, 0)
	root.add_child(box)
	
	await process_frame
	await RenderingServer.frame_post_draw
	
	var tex = vp.get_texture()
	print("tex valid: ", tex != null)
	var img = tex.get_image()
	print("img valid: ", img != null)
	if img:
		print("img size: ", img.get_size(), " format: ", img.get_format())
		var col = img.get_pixel(256, 256)
		print("center pixel col: ", col)
	quit(0)