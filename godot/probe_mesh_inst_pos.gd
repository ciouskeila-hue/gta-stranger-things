extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	get_root().add_child(inst)
	await process_frame
	var skel = inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	for c in skel.get_children():
		if c is MeshInstance3D:
			var gtr = c.global_transform
			print(c.name, " visible=", c.visible, " pos=", c.position, " gpos=", gtr.origin, " scale=", c.scale)
	quit()