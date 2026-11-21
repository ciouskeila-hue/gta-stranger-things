extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	var eyes = inst.find_child("Nancy_Eyes", true, false) as MeshInstance3D
	var arrs = eyes.mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arrs[Mesh.ARRAY_VERTEX]
	var uvs: PackedVector2Array = arrs[Mesh.ARRAY_TEX_UV]
	var mat = eyes.get_active_material(0) as StandardMaterial3D
	var img = mat.albedo_texture.get_image()
	
	# Sample vertices on right eye (x > 0)
	print("Sampling 10 vertices on right eye:")
	var count := 0
	for i in range(verts.size()):
		var v = verts[i]
		if v.x > 0.015 and v.z > 0.12:
			var uv = uvs[i]
			var px = clamp(int(uv.x * img.get_width()), 0, img.get_width() - 1)
			var py = clamp(int(uv.y * img.get_height()), 0, img.get_height() - 1)
			var col = img.get_pixel(px, py)
			print("Vert: ", v, " UV: ", uv, " Col: ", col)
			count += 1
			if count >= 8: break
	quit()