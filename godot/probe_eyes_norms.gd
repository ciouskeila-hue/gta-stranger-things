extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	var eyes = inst.find_child("Nancy_Eyes", true, false) as MeshInstance3D
	var arrs = eyes.mesh.surface_get_arrays(0)
	var norms: PackedVector3Array = arrs[Mesh.ARRAY_NORMAL]
	print("Eyes total normals: ", norms.size())
	var avg_norm := Vector3.ZERO
	for n in norms: avg_norm += n
	avg_norm /= norms.size()
	print("Eyes average normal: ", avg_norm)
	print("First 5 normals: ", [norms[0], norms[1], norms[2], norms[3], norms[4]])
	
	# Check cull mode and shading mode of material
	var mat = eyes.get_active_material(0) as StandardMaterial3D
	print("cull_mode: ", mat.cull_mode)
	print("shading_mode: ", mat.shading_mode)
	print("roughness: ", mat.roughness)
	print("metallic: ", mat.metallic)
	quit()