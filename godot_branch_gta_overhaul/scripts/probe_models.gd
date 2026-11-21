extends SceneTree
## Render every building GLB on its own, on a neutral backdrop.
##
## The in-world landmark shots cannot be used to judge a model: the camera has
## to frame a whole street, so a building is 200 px tall and a flat roof or a
## floating plinth is invisible. This probe puts ONE model in an empty scene,
## frames it to fill the image, and lights it neutrally, so what it looks like
## is what the model is - no fog, no street clutter, no other building behind it.
##
## Two views per model: a 3/4 view (isometric-ish, shows massing and roof) and a
## straight-on front elevation (shows whether the facade is actually a facade).
##
## Output: shots/models/<name>_34.png and shots/models/<name>_front.png
## Run windowed (Vulkan): --headless draws nothing.

const OUT := "res://shots/models"
const DIR := "res://assets/buildings"

var _log: FileAccess


func _say(s: String) -> void:
	print(s)
	if _log:
		_log.store_line(s)
		_log.flush()


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	_log = FileAccess.open(ProjectSettings.globalize_path(OUT.path_join("build_log.txt")),
			FileAccess.WRITE)

	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.55, 0.58, 0.62)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.75, 0.78, 0.82)
	e.ambient_light_energy = 0.55
	e.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.environment = e
	root.add_child(env)

	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-42, -135, 0)
	sun.light_energy = 1.5
	sun.shadow_enabled = true
	root.add_child(sun)

	var cam := Camera3D.new()
	cam.fov = 45.0
	cam.far = 4000.0
	root.add_child(cam)
	cam.current = true

	var names: Array[String] = []
	var d := DirAccess.open(DIR)
	if d == null:
		_say("NO DIR " + DIR)
		quit(1)
		return
	d.list_dir_begin()
	var f := d.get_next()
	while f != "":
		if f.ends_with(".glb"):
			names.append(f.get_basename())
		f = d.get_next()
	names.sort()
	_say("MODELS %d: %s" % [names.size(), ", ".join(names)])

	for nm in names:
		var path := DIR.path_join(nm + ".glb")
		var packed := load(path) as PackedScene
		if packed == null:
			_say("LOAD FAILED " + nm)
			continue
		var inst := packed.instantiate()
		root.add_child(inst)
		# Let the renderer build the meshes before measuring the bounds.
		for i in 3:
			await process_frame

		var box: AABB = _aabb(inst)
		if box.size == Vector3.ZERO:
			_say("%s: NO GEOMETRY" % nm)
			inst.queue_free()
			continue
		var c := box.get_center()
		var sz := box.size
		var radius: float = maxf(sz.length() * 0.5, 0.01)
		_say("%s: %.2f x %.2f x %.2f m  centre.y=%.2f  tris=%d"
				% [nm, sz.x, sz.y, sz.z, c.y, _tris(inst)])

		# 3/4 view: far enough out that the model's bounding sphere fits fov.
		var dist := radius / sin(deg_to_rad(cam.fov * 0.5)) * 1.15
		var dir := Vector3(1.0, 0.62, 1.0).normalized()
		cam.global_position = c + dir * dist
		cam.look_at(c, Vector3.UP)
		for i in 4:
			await process_frame
		_img(OUT.path_join(nm + "_34.png"))

		# Front elevation: due -Z, eye height at the model's mid-height.
		cam.global_position = c + Vector3(0.0, 0.0, dist)
		cam.look_at(c, Vector3.UP)
		for i in 3:
			await process_frame
		_img(OUT.path_join(nm + "_front.png"))

		inst.queue_free()
		for i in 2:
			await process_frame

	_say("DONE")
	quit(0)


func _img(path: String) -> void:
	var im: Image = root.get_texture().get_image()
	im.save_png(ProjectSettings.globalize_path(path))


## World-space bounds, so a GLB's own node transforms are included. get_aabb()
## alone is local, and every export here has a scale/rotation on the root.
func _aabb(n: Node) -> AABB:
	var acc: AABB = AABB()
	var have := false
	var stack: Array[Node] = [n]
	while not stack.is_empty():
		var cur: Node = stack.pop_back()
		if cur is MeshInstance3D and (cur as MeshInstance3D).mesh != null:
			var mi := cur as MeshInstance3D
			var b: AABB = mi.global_transform * mi.get_aabb()
			if not have:
				acc = b
				have = true
			else:
				acc = acc.merge(b)
		for ch in cur.get_children():
			stack.append(ch)
	return acc if have else AABB()


func _tris(n: Node) -> int:
	var t := 0
	var stack: Array[Node] = [n]
	while not stack.is_empty():
		var cur: Node = stack.pop_back()
		if cur is MeshInstance3D and (cur as MeshInstance3D).mesh != null:
			var m: Mesh = (cur as MeshInstance3D).mesh
			for si in m.get_surface_count():
				var arr := m.surface_get_arrays(si)
				var idx = arr[Mesh.ARRAY_INDEX]
				if idx != null:
					t += (idx as PackedInt32Array).size() / 3
				else:
					var vt = arr[Mesh.ARRAY_VERTEX]
					if vt != null:
						t += (vt as PackedVector3Array).size() / 3
		for ch in cur.get_children():
			stack.append(ch)
	return t