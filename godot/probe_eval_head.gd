extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	get_root().add_child(inst)
	var skel = inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	var head_idx = skel.find_bone("head")
	var head_gp = skel.get_bone_global_pose(head_idx).origin
	print("Head bone global pose: ", head_gp)
	
	# Let's inspect where the eye vertices sit relative to head bone
	var eyes = skel.get_node("Nancy_Eyes") as MeshInstance3D
	var emesh = eyes.mesh
	var arrs = emesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arrs[Mesh.ARRAY_VERTEX]
	var ecenter = Vector3.ZERO
	for v in verts:
		ecenter += v
	ecenter /= verts.size()
	print("Eyes raw center: ", ecenter)
	print("Eyes center scaled (x0.793482): ", ecenter * 0.793482)
	quit()