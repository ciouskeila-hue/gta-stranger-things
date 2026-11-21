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
	
	var rig_script = load("res://scripts/rig.gd") as GDScript
	var nancy_rig = rig_script.new()
	nancy_rig.build("nancy")
	vp.add_child(nancy_rig)
	nancy_rig.position = Vector3(0, 0, 0)
	nancy_rig.equip_outfit("jk_sailor", "female")
	await process_frame
	
	for child in nancy_rig.find_children("*", "MeshInstance3D"):
		var mi = child as MeshInstance3D
		print("Nancy Mesh: ", mi.name, " layers: ", mi.layers, " visible: ", mi.visible)
		
	quit()
