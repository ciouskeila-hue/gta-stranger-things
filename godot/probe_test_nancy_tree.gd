extends SceneTree

func _initialize() -> void:
	var vp := SubViewport.new()
	vp.size = Vector2i(800, 600)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)

	var rig_script = load("res://scripts/rig.gd") as GDScript
	var nancy_rig = rig_script.new()
	nancy_rig.build("nancy")
	vp.add_child(nancy_rig)
	await process_frame
	
	print("nancy_rig child count: ", nancy_rig.get_child_count())
	for c in nancy_rig.get_children():
		print("  child: ", c, " name: ", c.name)
		for c2 in c.get_children():
			print("    c2: ", c2, " name: ", c2.name, " type: ", c2.get_class())
			for c3 in c2.get_children():
				print("      c3: ", c3, " name: ", c3.name, " type: ", c3.get_class())
	quit()
