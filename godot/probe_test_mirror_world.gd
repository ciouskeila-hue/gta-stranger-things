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

	print("b.mirror_vp: ", b.mirror_vp)
	print("b.mirror_vp.find_world_3d(): ", b.mirror_vp.find_world_3d())
	print("vp.find_world_3d(): ", vp.find_world_3d())
	quit()
