extends SceneTree
## Render the rescaled Mike rig next to a known-good rig, so the skeleton remap
## is judged on the body rather than on the joint numbers. If scaling the joints
## without compensating the skin tears the mesh, this is where it shows.

const OUT := "res://shots/mike_rig"

var _vp: SubViewport


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	_vp = SubViewport.new()
	_vp.size = Vector2i(1100, 900)
	_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_vp.own_world_3d = true
	get_root().add_child(_vp)
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.10, 0.11, 0.13)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.60, 0.62, 0.68)
	e.ambient_light_energy = 1.0
	env.environment = e
	_vp.add_child(env)
	var sun := DirectionalLight3D.new()
	sun.rotation = Vector3(deg_to_rad(-40), deg_to_rad(30), 0)
	sun.light_energy = 1.4
	_vp.add_child(sun)
	var cam := Camera3D.new()
	cam.fov = 34.0
	_vp.add_child(cam)

	for id in ["mike", "hopper"]:
		var r := Rig.new()
		# Parent to the VIEWPORT, not the root: the camera that photographs this
		# lives in the SubViewport's own world, and a rig added to the main scene
		# tree is in a different world entirely — which is why every bearing came
		# back empty even with an unshaded magenta override.
		_vp.add_child(r)
		r.build(id)
		r.global_position = Vector3(0, 0, 0)
		r.rotation.y = 0.0
		for i in 30:
			await process_frame
		print("%s height=%.3f  arm_r len=%.3f  head=%s" % [
			id, r.height,
			float((r.arm_geo.get("r", {}) as Dictionary).get("len", 0.0)),
			str(r.head_position())])
		var box := _bounds(r)
		print("   bounds=%s  meshes=%d  visible=%s" % [
			str(box), _meshes(r).size(), _any_visible(r)])
		# Unshaded magenta override: if the silhouette still does not appear, the
		# problem is geometry/camera, not lighting or materials.
		if OS.get_environment("HAWKINS_DEBUG_PAINT") == "1":
			_debug_paint(r)
		var look := box.get_center()
		var rad := maxf(0.4, box.size.length() * 0.5)
		var d := rad / tan(deg_to_rad(cam.fov * 0.5)) * 1.2
		var bearings := {
			"front": Vector3(0, 0, d),
			"back": Vector3(0, 0, -d),
			"side": Vector3(d, 0, 0),
		}
		for tag in bearings.keys():
			cam.global_position = look + (bearings[tag] as Vector3)
			cam.look_at(look, Vector3.UP)
			await _shot("%s_%s" % [id, tag])
		r.queue_free()
		for i in 6:
			await process_frame
	print("done")
	quit()


func _any_visible(n: Node) -> bool:
	for mi in _meshes(n):
		if (mi as MeshInstance3D).is_visible_in_tree():
			return true
	return false


func _debug_paint(n: Node) -> void:
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(1.0, 0.15, 0.9)
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	for mi in _meshes(n):
		var mm := mi as MeshInstance3D
		if mm.mesh:
			for s in mm.mesh.get_surface_count():
				mm.set_surface_override_material(s, m)


func _bounds(n: Node) -> AABB:
	var out := AABB()
	var first := true
	for mi in _meshes(n):
		var m := mi as MeshInstance3D
		if m.mesh == null:
			continue
		var b: AABB = m.global_transform * m.get_aabb()
		if first:
			out = b
			first = false
		else:
			out = out.merge(b)
	return out


func _meshes(n: Node) -> Array:
	var r: Array = []
	if n is MeshInstance3D:
		r.append(n)
	for c in n.get_children():
		r.append_array(_meshes(c))
	return r


func _shot(tag: String) -> void:
	for i in 4:
		await process_frame
	await RenderingServer.frame_post_draw
	var img := _vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
		print("shot " + tag)