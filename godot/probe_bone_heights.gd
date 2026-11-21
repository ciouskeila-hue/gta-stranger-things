extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	get_root().add_child(inst)
	var skel = inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	var head_idx = skel.find_bone("head")
	print("head idx: ", head_idx)
	print("head global pose: ", skel.get_bone_global_pose(head_idx).origin)
	
	# Look through all bones
	for i in skel.get_bone_count():
		var bname = skel.get_bone_name(i)
		var gpos = skel.get_bone_global_pose(i).origin
		if bname in ["head", "neck_01", "spine_03", "pelvis", "Root"]:
			print("Bone ", bname, " gpos: ", gpos)
	quit()