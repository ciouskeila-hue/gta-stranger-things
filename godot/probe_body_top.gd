extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	var skel = inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	var body = skel.get_node("Nancy_Body") as MeshInstance3D
	
	# Find top-most vertex and head vertices of Body
	var mesh = body.mesh
	var arrs = mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arrs[Mesh.ARRAY_VERTEX]
	var top_v = Vector3.ZERO
	for v in verts:
		if v.y > top_v.y:
			top_v = v
	print("BODY top vertex in raw mesh: ", top_v)
	
	# Now let's see where body vertex is when skin is evaluated!
	# In Godot, when MeshInstance3D is child of Skeleton3D with Skin,
	# the vertices are transformed by bone transforms.
	# Let's inspect the AABB of body in world space
	get_root().add_child(inst)
	await process_frame
	print("BODY global transform: ", body.global_transform.origin)
	print("Inst global transform: ", inst.global_transform.origin)
	quit()