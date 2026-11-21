extends SceneTree

func _initialize() -> void:
	var glb = load("res://assets/people/nancy.glb") as PackedScene
	var inst = glb.instantiate()
	var skel = inst.get_node("Nancy_Rig/Skeleton3D")
	for child in skel.get_children():
		if child is MeshInstance3D:
			var mat = child.get_active_material(0)
			print("=== MESH: ", child.name, " ===")
			if mat is StandardMaterial3D:
				print("  albedo_color: ", mat.albedo_color)
				print("  albedo_texture: ", mat.albedo_texture)
				print("  roughness: ", mat.roughness)
				print("  metallic: ", mat.metallic)
				print("  transparency: ", mat.transparency)
				print("  cull_mode: ", mat.cull_mode)
				print("  shading_mode: ", mat.shading_mode)
			elif mat:
				print("  material class: ", mat.get_class())
			else:
				print("  NO MATERIAL")
	quit(0)