extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	var eyes = inst.find_child("Nancy_Eyes", true, false) as MeshInstance3D
	var arrs = eyes.mesh.surface_get_arrays(0)
	var uvs: PackedVector2Array = arrs[Mesh.ARRAY_TEX_UV]
	var in_top_right := 0
	var in_iris_range := 0
	for uv in uvs:
		if uv.x > 0.85 and uv.y > 0.85: in_top_right += 1
		if uv.x >= 0.35 and uv.x <= 0.65 and uv.y >= 0.35 and uv.y <= 0.65: in_iris_range += 1
	print("Eyes UV summary: total=", uvs.size(), " in_top_right(cornea shell)=", in_top_right, " in_iris_center=", in_iris_range)
	quit()