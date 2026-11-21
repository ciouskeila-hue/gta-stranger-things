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
	
	for c in b.get_children():
		print(" - boutique child: ", c.name, " type: ", c.get_class())
		if c is VisualInstance3D:
			print("   layers: ", c.layers, " pos: ", c.position)
			if c is MeshInstance3D and c.mesh:
				print("   mesh: ", c.mesh.get_class(), " aabb: ", c.mesh.get_aabb())
	quit()
