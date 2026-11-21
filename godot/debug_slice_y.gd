extends SceneTree

func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	root.add_child(inst)

	var skel = inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	var body = skel.get_node("Nancy_Body") as MeshInstance3D
	var mat = body.get_active_material(0)
	print("BODY MAT: ", mat)
	if mat is StandardMaterial3D:
		print("ALBEDO TEX: ", mat.albedo_texture)
		print("ALBEDO COLOR: ", mat.albedo_color)
	quit(0)
