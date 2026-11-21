extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	var eyes = inst.find_child("Nancy_Eyes", true, false) as MeshInstance3D
	var arrs = eyes.mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arrs[Mesh.ARRAY_VERTEX]
	var min_z = 999.0; var max_z = -999.0
	var min_y = 999.0; var max_y = -999.0
	for v in verts:
		min_y = min(min_y, v.y); max_y = max(max_y, v.y)
		min_z = min(min_z, v.z); max_z = max(max_z, v.z)
	print("Nancy_Eyes vertices Z range: [", min_z, ",", max_z, "] Y range: [", min_y, ",", max_y, "]")
	
	var body = inst.find_child("Nancy_Body", true, false) as MeshInstance3D
	var barrs = body.mesh.surface_get_arrays(0)
	var bverts: PackedVector3Array = barrs[Mesh.ARRAY_VERTEX]
	var face_z = -999.0
	for v in bverts:
		if v.y >= 1.20 and v.y <= 1.24 and abs(v.x) <= 0.05:
			face_z = max(face_z, v.z)
	print("Nancy_Body eyelid/face Z at eye height: ", face_z)
	quit()