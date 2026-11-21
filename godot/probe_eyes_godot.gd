extends SceneTree

func _initialize() -> void:
	var nancy_scene = load("res://assets/people/nancy.glb") as PackedScene
	var nancy_root = nancy_scene.instantiate()
	var eyes = nancy_root.get_node_or_null("Nancy_Rig/Skeleton3D/Nancy_Eyes") as MeshInstance3D
	print("Eyes found: ", eyes != null)
	if eyes:
		print("Eyes visible: ", eyes.visible)
		var mat = eyes.get_active_material(0)
		print("Eyes active material: ", mat)
		if mat is StandardMaterial3D:
			print("  Eyes albedo_color: ", mat.albedo_color)
			print("  Eyes albedo_texture: ", mat.albedo_texture)
			print("  Eyes transparency: ", mat.transparency)
			print("  Eyes cull_mode: ", mat.cull_mode)
	quit(0)