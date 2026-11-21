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
	
	# Cull ALL children of boutique from mirror_cam
	for child in b.get_children():
		if child is VisualInstance3D:
			child.layers = 2
	
	# Create a bright unshaded sphere right at (0, 1.25, 0)
	var mi := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 0.5
	sm.height = 1.0
	mi.mesh = sm
	var mat := StandardMaterial3D.new()
	mat.shading_mode = StandardMaterial3D.SHADING_MODE_UNSHADED
	mat.albedo_color = Color(1, 0, 0)
	mi.material_override = mat
	mi.position = Vector3(0, 1.25, 0)
	mi.layers = 1
	vp.add_child(mi)
	
	var cam := Camera3D.new()
	cam.position = Vector3(0, 1.25, 2.0)
	vp.add_child(cam)
	
	for i in 5:
		b.update_mirror(cam, mi)
		await process_frame
		
	var img = b.mirror_vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path("res://shots/test_mirror_sphere.png"))
		print("Saved test_mirror_sphere.png")
	quit()
