extends SceneTree
## Photograph the enemy art on its own, from the front and the side, on a plain
## backdrop. Comparing these against ref/demogorgon is the only way to judge
## "it looks like the show" without the town and the dusk lighting hiding the
## silhouette.

const OUT := "res://shots/enemy"

var _vp: SubViewport
var _log: FileAccess


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	_log = FileAccess.open(ProjectSettings.globalize_path("res://enemy_probe.log"), FileAccess.WRITE)
	_vp = SubViewport.new()
	_vp.size = Vector2i(900, 1100)
	_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_vp.own_world_3d = true
	get_root().add_child(_vp)
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.07, 0.07, 0.08)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.55, 0.56, 0.60)
	e.ambient_light_energy = 1.0
	e.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.environment = e
	_vp.add_child(env)

	var sun := DirectionalLight3D.new()
	sun.rotation = Vector3(deg_to_rad(-38), deg_to_rad(34), 0)
	sun.light_energy = 1.35
	_vp.add_child(sun)
	var fill := DirectionalLight3D.new()
	fill.rotation = Vector3(deg_to_rad(-14), deg_to_rad(-140), 0)
	fill.light_energy = 0.65
	fill.light_color = Color(0.75, 0.80, 1.0)
	_vp.add_child(fill)

	var cam := Camera3D.new()
	cam.fov = 34.0
	_vp.add_child(cam)

	for kind in ["demogorgon", "soldier"]:
		var path := "res://assets/enemies/%s.glb" % kind
		if not ResourceLoader.exists(path):
			_mark("%s: missing" % kind)
			continue
		var root := Node3D.new()
		_vp.add_child(root)
		var art := (load(path) as PackedScene).instantiate() as Node3D
		# Same yaw the game applies, so this is what the player sees.
		art.rotation.y = PI
		root.add_child(art)
		_apply_vc(art)
		var box := _bounds(art)
		var h := box.size.y
		var mid := box.get_center()
		_mark("%s: height=%.2f m  width=%.2f depth=%.2f  tris=%d" % [
			kind, h, box.size.x, box.size.z, _tris(art)])
		for i in 6:
			await process_frame
		var dist := h * 1.62
		var shots := {
			"front": Vector3(0.0, 0.0, 1.0),
			"side": Vector3(1.0, 0.0, 0.0),
			"three_quarter": Vector3(0.72, 0.0, 0.69),
		}
		for tag in shots.keys():
			var v: Vector3 = shots[tag]
			cam.global_position = mid + v.normalized() * dist + Vector3(0, h * 0.06, 0)
			cam.look_at(mid + Vector3(0, h * 0.10, 0), Vector3.UP)
			await _shot("%s_%s" % [kind, tag])
			# Head close-up: the petals are the whole read of the creature.
			cam.global_position = mid + v.normalized() * (h * 0.55) + Vector3(0, h * 0.30, 0)
			cam.look_at(mid + Vector3(0, h * 0.36, 0), Vector3.UP)
			await _shot("%s_%s_head" % [kind, tag])
			if tag != "front":
				continue
		root.queue_free()
		for i in 4:
			await process_frame
	_mark("done")
	quit()


func _apply_vc(n: Node) -> void:
	if n is MeshInstance3D:
		var mi := n as MeshInstance3D
		if mi.mesh:
			for s in mi.mesh.get_surface_count():
				var m := mi.mesh.surface_get_material(s)
				if m is StandardMaterial3D and not (m as StandardMaterial3D).vertex_color_use_as_albedo:
					var sm := (m as StandardMaterial3D).duplicate() as StandardMaterial3D
					sm.vertex_color_use_as_albedo = true
					mi.set_surface_override_material(s, sm)
	for c in n.get_children():
		_apply_vc(c)


func _bounds(n: Node) -> AABB:
	var out := AABB()
	var first := true
	for mi in _meshes(n):
		var b: AABB = (mi as MeshInstance3D).global_transform * (mi as MeshInstance3D).get_aabb()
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


func _tris(n: Node) -> int:
	var t := 0
	for mi in _meshes(n):
		var mesh := (mi as MeshInstance3D).mesh
		if mesh:
			for s in mesh.get_surface_count():
				var arr := mesh.surface_get_arrays(s)
				var idx: Variant = arr[Mesh.ARRAY_INDEX]
				t += (idx as PackedInt32Array).size() / 3 if idx is PackedInt32Array else 0
	return t


func _shot(tag: String) -> void:
	for i in 3:
		await process_frame
	await RenderingServer.frame_post_draw
	var img := _vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
		_mark("shot " + tag)


func _mark(s: String) -> void:
	print(s)
	if _log:
		_log.store_line(s)
		_log.flush()
