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
	
	var skel = nancy_rig.find_child("Skeleton3D", true, false)
	print("Skeleton child count: ", skel.get_child_count())
	for c in skel.get_children():
		print("  skel child: ", c.name, " type: ", c.get_class())
		if c is MeshInstance3D:
			print("    mesh layers: ", c.layers, " visible: ", c.visible)
	quit()
