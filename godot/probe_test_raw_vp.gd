extends SceneTree

func _initialize() -> void:
	print("Init start")
	var vp := SubViewport.new()
	vp.size = Vector2i(640, 360)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	get_root().add_child(vp)
	
	var cam := Camera3D.new()
	cam.position = Vector3(0, 1, 2)
	vp.add_child(cam)
	
	var mesh_inst := MeshInstance3D.new()
	var box := BoxMesh.new()
	mesh_inst.mesh = box
	vp.add_child(mesh_inst)

	for i in 5:
		await process_frame
	
	var img = vp.get_texture().get_image()
	print("Direct get_image: ", img != null, " size: ", img.get_size() if img else "null")
	if img:
		img.save_png(ProjectSettings.globalize_path("res://shots/test_vp.png"))
		print("Saved test_vp.png")
	quit()
