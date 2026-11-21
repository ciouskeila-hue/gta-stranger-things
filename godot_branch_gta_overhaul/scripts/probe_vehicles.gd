extends SceneTree
## Render each vehicle GLB on its own, on a neutral backdrop.
##
## Same reason as probe_models.gd: a car parked in a street shot is 40 px wide
## and nothing about its silhouette can be judged. The brief says the vehicles
## are allowed to be rough for now but should not be embarrassing, so this
## measures what is actually in the file.
##
## Output: shots/models/veh_<name>_34.png, veh_<name>_front.png
## Run windowed (Vulkan): --headless draws nothing.

const OUT := "res://shots/models"
const DIR := "res://assets/vehicles"

var _log: FileAccess


func _say(s: String) -> void:
	print(s)
	if _log:
		_log.store_line(s)
		_log.flush()


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	_log = FileAccess.open(ProjectSettings.globalize_path(OUT.path_join("vehicle_log.txt")),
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

	for nm in names:
		var packed := load(DIR.path_join(nm + ".glb")) as PackedScene
		if packed == null:
			_say("LOAD FAILED " + nm)
			continue
		var inst := packed.instantiate()
		root.add_child(inst)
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
		_say("%s: %.2f x %.2f x %.2f m  tris=%d"
				% [nm, sz.x, sz.y, sz.z, _tris(inst)])

		var dist: float = radius / sin(deg_to_rad(cam.fov * 0.5)) * 1.05
		cam.global_position = c + Vector3(1.0, 0.45, 1.0).normalized() * dist
		cam.look_at(c, Vector3.UP)
		for i in 4:
			await process_frame
		_img(OUT.path_join("veh_" + nm + "_34.png"))

		cam.global_position = c + Vector3(0.0, 0.22, 1.0).normalized() * dist
		cam.look_at(c, Vector3.UP)
		for i in 3:
			await process_frame
		_img(OUT.path_join("veh_" + nm + "_front.png"))

		inst.queue_free()
		for i in 2:
			await process_frame

	_say("DONE")
	quit(0)


func _img(path: String) -> void:
	var im: Image = root.get_texture().get_image()
	im.save_png(ProjectSettings.globalize_path(path))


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