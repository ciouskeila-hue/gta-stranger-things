extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	var skel = inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	var eyes = skel.get_node("Nancy_Eyes") as MeshInstance3D
	var head_idx = skel.find_bone("head")
	var head_pose = skel.get_bone_pose(head_idx)
	print("head pose origin: ", head_pose.origin)
	print("eyes parent: ", eyes.get_parent().name)
	print("eyes position: ", eyes.position)
	print("eyes skin: ", eyes.skin != null)
	print("eyes skeleton path: ", eyes.skeleton)
	quit()