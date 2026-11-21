extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	var eyes = inst.find_child("Nancy_Eyes", true, false) as MeshInstance3D
	if eyes:
		print("Eyes mesh surfaces: ", eyes.mesh.get_surface_count())
		for s in range(eyes.mesh.get_surface_count()):
			var mat = eyes.get_active_material(s)
			print("Surface ", s, " mat: ", mat.resource_name if mat else "null")
			if mat is StandardMaterial3D:
				var sm = mat as StandardMaterial3D
				print("  albedo_color: ", sm.albedo_color)
				print("  albedo_texture: ", sm.albedo_texture != null)
				if sm.albedo_texture:
					print("  tex path: ", sm.albedo_texture.resource_path)
	quit()