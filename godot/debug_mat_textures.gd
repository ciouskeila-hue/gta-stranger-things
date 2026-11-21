extends SceneTree

func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	root.add_child(inst)

	var skel = inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	for c in skel.get_children():
		if c is MeshInstance3D:
			print("MESH: ", c.name)
			print("  active mat: ", c.get_active_material(0))
			var mat = c.get_active_material(0)
			if mat is StandardMaterial3D:
				print("  albedo_color: ", mat.albedo_color)
				print("  albedo_texture: ", mat.albedo_texture)
	quit(0)
