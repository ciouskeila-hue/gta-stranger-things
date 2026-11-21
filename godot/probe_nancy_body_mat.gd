extends SceneTree

func _initialize() -> void:
	var nancy_scene = load("res://assets/people/nancy.glb") as PackedScene
	var nancy_root = nancy_scene.instantiate()
	var body = nancy_root.get_node("Nancy_Rig/Skeleton3D/Nancy_Body") as MeshInstance3D
	print("Body surfaces:", body.mesh.get_surface_count())
	var mat = body.get_active_material(0)
	print("Body active material:", mat)
	if mat is StandardMaterial3D:
		print("  albedo_color:", mat.albedo_color)
		print("  albedo_texture:", mat.albedo_texture)
	var override_mat = body.get_surface_override_material(0)
	print("Body surface override material:", override_mat)
	quit(0)