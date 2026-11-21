extends SceneTree
## In game the trees read as bare sticks; at 4 m the same asset clearly has a
## canopy. The difference is distance, so the suspect is the mip chain: as a
## leaf card shrinks, its mip alpha falls and the scissor cuts it away. Renders
## the same stand at 25 m four ways to find which setting holds up.

const OUT := "res://shots"
const WB := preload("res://scripts/world_builder.gd")


func _initialize() -> void:
	for mode in ["mip", "nomip", "blend", "noscissor"]:
		var vp := _setup()
		var wb: Node3D = WB.new()
		vp.add_child(wb)
		var mesh: Mesh = wb._flatten_scene(load("res://assets/trees/tree_broad.glb"))
		for s in mesh.get_surface_count():
			var mat: Material = mesh.surface_get_material(s)
			var sm := wb._fix_leaf_alpha(mat) as StandardMaterial3D
			if sm and sm.transparency != BaseMaterial3D.TRANSPARENCY_DISABLED:
				var o := sm.duplicate() as StandardMaterial3D
				if mode == "nomip":
					# Disabling mipmaps entirely: every screen pixel samples the
					# top level, so a leaf card can never average down to nothing.
					o.texture_filter = BaseMaterial3D.TEXTURE_FILTER_LINEAR
				elif mode == "blend":
					o.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
				elif mode == "noscissor":
					o.transparency = BaseMaterial3D.TRANSPARENCY_DISABLED
				mesh.surface_set_material(s, o)
			else:
				mesh.surface_set_material(s, sm if sm else mat)

		for i in 5:
			var mi := MeshInstance3D.new()
			mi.mesh = mesh
			mi.position = Vector3((i - 2) * 2.2, 0, 0)
			mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			vp.add_child(mi)

		await process_frame
		await process_frame
		var cam := Camera3D.new()
		vp.add_child(cam)
		cam.current = true
		cam.fov = 62.0
		# Standing where the player stands, looking at trees 25 m away.
		cam.look_at_from_position(Vector3(0, 1.7, 25.0), Vector3(0, 2.0, 0), Vector3.UP)
		for i in 10:
			await process_frame
		await RenderingServer.frame_post_draw
		vp.get_texture().get_image().save_png(
			ProjectSettings.globalize_path(OUT.path_join("tmip_%s.png" % mode)))
		print("saved " + mode)
		vp.queue_free()
	quit()


func _setup() -> SubViewport:
	var vp := SubViewport.new()
	vp.size = Vector2i(760, 420)
	vp.own_world_3d = true
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	get_root().add_child(vp)
	var we := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.62, 0.72, 0.84)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.9, 0.93, 1.0)
	env.ambient_light_energy = 1.1
	we.environment = env
	vp.add_child(we)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-40, 30, 0)
	sun.light_energy = 1.3
	vp.add_child(sun)
	return vp