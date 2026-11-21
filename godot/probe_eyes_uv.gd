extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	var eyes = inst.find_child("Nancy_Eyes", true, false) as MeshInstance3D
	var arrs = eyes.mesh.surface_get_arrays(0)
	var uvs: PackedVector2Array = arrs[Mesh.ARRAY_TEX_UV]
	var min_u = 999.0; var max_u = -999.0; var min_v = 999.0; var max_v = -999.0
	for uv in uvs:
		min_u = min(min_u, uv.x); max_u = max(max_u, uv.x)
		min_v = min(min_v, uv.y); max_v = max(max_v, uv.y)
	print("Eyes UV range: U=[", min_u, ",", max_u, "] V=[", min_v, ",", max_v, "]")
	
	# Sample image pixels from albedo_texture
	var mat = eyes.get_active_material(0) as StandardMaterial3D
	var tex = mat.albedo_texture
	var img = tex.get_image()
	print("Eye texture size: ", img.get_width(), "x", img.get_height())
	print("Center pixel (0.5, 0.5): ", img.get_pixel(img.get_width()/2, img.get_height()/2))
	print("Corner pixel (0.1, 0.1): ", img.get_pixel(img.get_width()/10, img.get_height()/10))
	quit()