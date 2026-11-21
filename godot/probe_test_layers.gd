extends SceneTree

func _initialize() -> void:
	var b_script = load("res://scripts/boutique_shop.gd") as GDScript
	var b = b_script.new()
	get_root().add_child(b)
	await process_frame
	
	print("mirror_mesh layers: ", b.mirror_mesh.layers)
	print("mirror_cam cull_mask: ", b.mirror_cam.cull_mask)
	# Check frame layers
	for child in b.get_children():
		if child is MeshInstance3D:
			print("Child MeshInstance3D: ", child, " name: ", child.name, " layers: ", child.layers)
	quit()
