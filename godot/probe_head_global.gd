extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	var skel = inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	var head_idx = skel.find_bone("head")
	var t = skel.get_bone_global_pose(head_idx)
	print("head global pose in skel: ", t.origin)
	
	# Check Nancy_Eyes in scene tree
	var eyes = inst.find_child("Nancy_Eyes", true, false) as Node3D
	if eyes:
		print("found Nancy_Eyes! parent=", eyes.get_parent().name, " pos=", eyes.position, " global_pos=", eyes.global_position)
	else:
		print("Nancy_Eyes NOT FOUND in tree!")
	quit()