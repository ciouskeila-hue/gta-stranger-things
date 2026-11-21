extends SceneTree
func _initialize():
	var b = load("res://scripts/boutique_shop.gd").new()
	get_root().add_child(b)
	print("b.mirror_vp: ", b.mirror_vp)
	print("b.mirror_cam: ", b.mirror_cam)
	print("b.mirror_vp get_texture(): ", b.mirror_vp.get_texture())
	print("b.mirror_vp world_3d: ", b.mirror_vp.find_world_3d())
	quit()
