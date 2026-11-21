extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	var eyes = inst.find_child("Nancy_Eyes", true, false) as MeshInstance3D
	var body = inst.find_child("Nancy_Body", true, false) as MeshInstance3D
	print("Eyes node: ", eyes != null, " visible: ", eyes.visible if eyes else false)
	print("Body node: ", body != null)
	
	# Let's inspect where eyes mesh is in 3D relative to camera
	if eyes:
		var arrs = eyes.mesh.surface_get_arrays(0)
		var verts: PackedVector3Array = arrs[Mesh.ARRAY_VERTEX]
		var avg := Vector3.ZERO
		for v in verts: avg += v
		avg /= verts.size()
		print("Eyes average vertex pos: ", avg)
		
	# Let's check material
	var emat = eyes.get_active_material(0) as StandardMaterial3D
	print("Eyes material: ", emat.resource_name, " albedo_color: ", emat.albedo_color, " tex: ", emat.albedo_texture != null)
	quit()