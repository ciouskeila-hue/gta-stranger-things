extends SceneTree

func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	root.add_child(inst)

	var skel = inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	for b in range(skel.get_bone_count()):
		var bname = skel.get_bone_name(b)
		var pose_t = skel.get_bone_pose_position(b)
		var pose_r = skel.get_bone_pose_rotation(b)
		var pose_s = skel.get_bone_pose_scale(b)
		var rest = skel.get_bone_rest(b)
		if pose_t != Vector3.ZERO or pose_r != Quaternion.IDENTITY or pose_s != Vector3.ONE:
			print("NON-IDENTITY POSE BONE: ", b, " (", bname, ") pose_t=", pose_t, " pose_r=", pose_r, " pose_s=", pose_s)
	print("CHECK COMPLETE")
	quit(0)
