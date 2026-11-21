extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	var body = inst.find_child("Nancy_Body", true, false) as MeshInstance3D
	var arrs = body.mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arrs[Mesh.ARRAY_VERTEX]
	var max_y = -999.0
	for v in verts:
		max_y = max(max_y, v.y)
	print("Nancy_Body top Y vertex: ", max_y)
	
	var eyes = inst.find_child("Nancy_Eyes", true, false) as MeshInstance3D
	var earrs = eyes.mesh.surface_get_arrays(0)
	var everts: PackedVector3Array = earrs[Mesh.ARRAY_VERTEX]
	var emax_y = -999.0
	for v in everts:
		emax_y = max(emax_y, v.y)
	print("Nancy_Eyes top Y vertex: ", emax_y)
	quit()