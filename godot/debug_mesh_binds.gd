extends SceneTree

func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	root.add_child(inst)

	var skel = inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	for c in skel.get_children():
		if c is MeshInstance3D:
			var m = c.mesh
			var aabb = m.get_aabb()
			print(c.name, " Mesh AABB: pos=", aabb.position, " size=", aabb.size)
			if c.skin:
				print("  Skin bind count: ", c.skin.get_bind_count())
				for i in range(mini(3, c.skin.get_bind_count())):
					print("    bind[", i, "] bone=", c.skin.get_bind_bone(i), " name=", c.skin.get_bind_name(i), " pose_origin=", c.skin.get_bind_pose(i).origin)
	quit(0)
