extends SceneTree

func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	root.add_child(inst)

	var skel = inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	for c in skel.get_children():
		if c is MeshInstance3D:
			print(c.name, ":")
			print("  local_transform = ", c.transform)
			print("  global_transform = ", c.global_transform)
			print("  top_level = ", c.top_level)
			print("  skeleton = ", c.skeleton)
			print("  skin = ", c.skin)
	quit(0)
