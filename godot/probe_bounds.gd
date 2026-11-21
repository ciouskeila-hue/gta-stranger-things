extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	var skel = inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	var head_idx = skel.find_bone("head")
	print("head rest = ", skel.get_bone_rest(head_idx).origin)
	for c in skel.get_children():
		if c is MeshInstance3D:
			var aabb = c.mesh.get_aabb()
			print(c.name, " aabb=", aabb, " center=", aabb.get_center(), " max=", aabb.position + aabb.size)
	quit()