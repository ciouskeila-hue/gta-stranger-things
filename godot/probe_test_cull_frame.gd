extends SceneTree

func _initialize() -> void:
	var vp := SubViewport.new()
	vp.size = Vector2i(800, 600)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)

	var b_script = load("res://scripts/boutique_shop.gd") as GDScript
	var b = b_script.new()
	vp.add_child(b)
	
	# Move frame far behind mirror quad
	for child in b.get_children():
		if child is MeshInstance3D and child != b.mirror_mesh:
			child.layers = 2 # Also cull frame from mirror camera
	
	var rig_script = load("res://scripts/rig.gd") as GDScript
	var nancy_rig = rig_script.new()
	nancy_rig.build("nancy")
	vp.add_child(nancy_rig)
	nancy_rig.position = Vector3(0, 0, 0)
	
	var cam := Camera3D.new()
	cam.position = Vector3(0.5, 1.3, 1.2)
	vp.add_child(cam)
	
	for i in 10:
		b.update_mirror(cam, nancy_rig)
		await process_frame
		
	var img = b.mirror_vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path("res://shots/test_mirror_culled_frame.png"))
		print("Saved test_mirror_culled_frame.png")
	quit()
