extends SceneTree

func _initialize() -> void:
	var nancy_scene = load("res://assets/people/nancy.glb") as PackedScene
	var nancy_root = nancy_scene.instantiate()
	var body = nancy_root.get_node("Nancy_Rig/Skeleton3D/Nancy_Body") as MeshInstance3D
	var mesh = body.mesh
	var arr = mesh.surface_get_arrays(0)
	var uvs = arr[Mesh.ARRAY_TEX_UV]
	print("UV array present: ", uvs != null)
	if uvs is PackedVector2Array:
		print("UV count: ", uvs.size())
		if uvs.size() > 0:
			print("Sample UVs: ", uvs[0], uvs[100], uvs[500])
	quit(0)