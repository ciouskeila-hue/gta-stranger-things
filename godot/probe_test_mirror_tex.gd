extends SceneTree

func _initialize() -> void:
	var vp := SubViewport.new()
	vp.size = Vector2i(800, 600)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)

	var b_script = load("res://scripts/boutique_shop.gd") as GDScript
	var b = b_script.new()
	vp.add_child(b)
	await process_frame

	print("b.mirror_mesh.material_override: ", b.mirror_mesh.material_override)
	var mat = b.mirror_mesh.material_override as StandardMaterial3D
	print("mat.albedo_texture: ", mat.albedo_texture)
	var vpt = mat.albedo_texture as ViewportTexture
	print("vpt: ", vpt)
	if vpt:
		print("vpt viewport_path: ", vpt.viewport_path)
		var img = vpt.get_image()
		print("vpt.get_image(): ", img != null, " size: ", img.get_size() if img else "null")
	quit()
