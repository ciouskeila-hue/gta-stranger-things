extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	var skel = inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	var body = skel.get_node("Nancy_Body") as MeshInstance3D
	var eyes = skel.get_node("Nancy_Eyes") as MeshInstance3D
	
	# Compute vertex ranges
	var mesh = body.mesh
	var arrs = mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arrs[Mesh.ARRAY_VERTEX]
	var min_z = 999.0
	var max_z = -999.0
	var min_y = 999.0
	var max_y = -999.0
	var min_x = 999.0
	var max_x = -999.0
	for v in verts:
		min_x = min(min_x, v.x); max_x = max(max_x, v.x)
		min_y = min(min_y, v.y); max_y = max(max_y, v.y)
		min_z = min(min_z, v.z); max_z = max(max_z, v.z)
	print("BODY raw vertex bounds: X=[", min_x, ",", max_x, "] Y=[", min_y, ",", max_y, "] Z=[", min_z, ",", max_z, "]")
	
	var emesh = eyes.mesh
	var earrs = emesh.surface_get_arrays(0)
	var everts: PackedVector3Array = earrs[Mesh.ARRAY_VERTEX]
	var emin_z = 999.0; var emax_z = -999.0; var emin_y = 999.0; var emax_y = -999.0
	for v in everts:
		emin_y = min(emin_y, v.y); emax_y = max(emax_y, v.y)
		emin_z = min(emin_z, v.z); emax_z = max(emax_z, v.z)
	print("EYES raw vertex bounds: Y=[", emin_y, ",", emax_y, "] Z=[", emin_z, ",", emax_z, "]")
	quit()