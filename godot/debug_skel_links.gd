extends SceneTree

func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	root.add_child(inst)

	var skel = inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	for c in skel.get_children():
		if c is MeshInstance3D:
			print(c.name, " parent: ", c.get_parent().name, " top_level: ", c.top_level, " skeleton: ", c.skeleton)
			# print active skin if any
			if c.skin:
				print("  skin bind count: ", c.skin.get_bind_count())
	quit(0)
