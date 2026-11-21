extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	get_root().add_child(inst)
	await process_frame
	await RenderingServer.frame_post_draw
	
	# Look at Camera3D visible objects
	var skel = inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	for c in skel.get_children():
		if c is MeshInstance3D:
			print(c.name, " mesh aabb in skel: ", c.get_aabb())
	quit()