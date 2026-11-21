extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/test_bmesh.glb") as PackedScene
	var inst = ps.instantiate()
	var skel = inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	var eyes = skel.get_node("Nancy_Eyes") as MeshInstance3D
	var mesh = eyes.mesh
	var arrs = mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arrs[Mesh.ARRAY_VERTEX]
	var min_z = 999.0; var max_z = -999.0
	for v in verts:
		min_z = min(min_z, v.z); max_z = max(max_z, v.z)
	print("BMESH EYES Z: [", min_z, ",", max_z, "]")
	quit()