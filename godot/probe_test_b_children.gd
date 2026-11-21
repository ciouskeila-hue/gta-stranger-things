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
	await process_frame
	
	for child in b.get_children():
		print("Child of b: ", child, " name: ", child.name)
		if child is VisualInstance3D:
			print("  is VisualInstance3D, layers: ", child.layers)
			if child is MeshInstance3D and child.mesh:
				print("  mesh: ", child.mesh.get_class(), " aabb: ", child.mesh.get_aabb())
	quit()
