extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	var body = inst.find_child("Nancy_Body", true, false) as MeshInstance3D
	var arrs = body.mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arrs[Mesh.ARRAY_VERTEX]
	var in_socket := 0
	for v in verts:
		if v.y >= 1.20 and v.y <= 1.24 and abs(v.x) >= 0.015 and abs(v.x) <= 0.045 and v.z >= 0.11:
			in_socket += 1
	print("Body vertices in eye opening: ", in_socket)
	quit()