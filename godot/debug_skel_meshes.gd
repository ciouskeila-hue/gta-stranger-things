extends SceneTree

func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	root.add_child(inst)

	var skel = inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	for c in skel.get_children():
		if c is MeshInstance3D:
			print(c.name, ":")
			print("  position = ", c.position)
			print("  scale = ", c.scale)
			print("  rotation = ", c.rotation)
			print("  skeleton = ", c.skeleton)
			if c.skin:
				print("  skin bind count = ", c.skin.get_bind_count())
				# print first bind pose
				print("  bind[0] pose = ", c.skin.get_bind_pose(0))
				print("  bind[1] pose = ", c.skin.get_bind_pose(1))
	quit(0)
