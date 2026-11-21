extends SceneTree

func _initialize() -> void:
	var nancy_scene = load("res://assets/people/nancy.glb") as PackedScene
	var nancy_root = nancy_scene.instantiate()
	var skel = nancy_root.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	print("--- SKELETON DIRECT CHILDREN ---")
	for c in skel.get_children():
		if c is MeshInstance3D:
			print("Mesh:", c.name, "visible:", c.visible)
			print("  surfaces:", c.mesh.get_surface_count())
			for s in range(c.mesh.get_surface_count()):
				var mat = c.get_active_material(s)
				if mat is StandardMaterial3D:
					print("    s", s, "albedo_col:", mat.albedo_color, "tex:", mat.albedo_texture != null, "transp:", mat.transparency)
				elif mat:
					print("    s", s, "mat class:", mat.get_class())
				else:
					print("    s", s, "mat is null")
	quit(0)