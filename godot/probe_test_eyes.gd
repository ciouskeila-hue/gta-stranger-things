extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/test_eyes.glb") as PackedScene
	var inst = ps.instantiate()
	var skel = inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	var eyes = skel.get_node("Nancy_Eyes") as MeshInstance3D
	print("Eyes global pos: ", eyes.global_position)
	print("Eyes local pos: ", eyes.position)
	print("Eyes aabb: ", eyes.mesh.get_aabb())
	quit()