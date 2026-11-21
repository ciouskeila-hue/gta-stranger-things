extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	var skel = inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	var body = skel.get_node("Nancy_Body") as MeshInstance3D
	var eyes = skel.get_node("Nancy_Eyes") as MeshInstance3D
	var hair = skel.get_node("Nancy_Hair") as MeshInstance3D
	print("BODY aabb: ", body.mesh.get_aabb())
	print("EYES aabb: ", eyes.mesh.get_aabb())
	print("HAIR aabb: ", hair.mesh.get_aabb())
	quit()