extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	var eyes = inst.find_child("Nancy_Eyes", true, false) as MeshInstance3D
	var arrs = eyes.mesh.surface_get_arrays(0)
	var uvs: PackedVector2Array = arrs[Mesh.ARRAY_TEX_UV]
	var mat = eyes.get_active_material(0) as StandardMaterial3D
	var img = mat.albedo_texture.get_image()
	print("low-poly eyes total verts: ", uvs.size())
	for i in range(min(15, uvs.size())):
		var uv = uvs[i]
		var px = clamp(int(uv.x * img.get_width()), 0, img.get_width() - 1)
		var py = clamp(int(uv.y * img.get_height()), 0, img.get_height() - 1)
		var col = img.get_pixel(px, py)
		print("UV: ", uv, " Col: ", col)
	quit()