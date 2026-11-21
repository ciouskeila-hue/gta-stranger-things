extends SceneTree
func _initialize():
	var rig_script = load("res://scripts/rig.gd") as GDScript
	var n = rig_script.new()
	n.build("nancy")
	print("nancy rig model: ", n.model.name)
	var mi = n._find_mesh_instance(n)
	print("nancy mesh instance: ", mi.name if mi else "null")
	if mi and mi.mesh:
		print("surfaces count: ", mi.mesh.get_surface_count())
		for s in mi.mesh.get_surface_count():
			var mat = mi.get_active_material(s)
			print("mat ", s, ": ", mat)
			if mat is StandardMaterial3D:
				print("  albedo_texture: ", mat.albedo_texture)
				print("  albedo_color: ", mat.albedo_color)
	quit()
