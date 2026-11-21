extends SceneTree
## Render one extracted interior GLB to a PNG so the geometry can be eyeballed.
##
##   godot --path <proj> --script res://scripts/shot_interior.gd -- <Room> <out.png>
##
## The camera pose is not invented: it is the room's own `hero_cam`, read out of
## the .blend by tools/blend_extract/extract_rooms.py. build_room.py placed that
## camera on the floor cell with the most open space around it, so rendering
## from it is a like-for-like check against the original *_hero.png.
##
## Blender Euler XYZ (x, y, z) with the camera looking down -Z maps to Godot as
##   rx' = -rx,  ry' = -rz,  rz' = -ry
## (Godot uses Y-up/south, Blender Z-up/north; Y and Z swap sign and order).

func _init() -> void:
	var args: PackedStringArray = OS.get_cmdline_user_args()
	var room: String = args[0] if args.size() > 0 else "GroceryStore_Room_01"
	var out_path: String = args[1] if args.size() > 1 else "res://shots/interior.png"

	var scene: PackedScene = load("res://assets/interiors/%s.glb" % room)
	if scene == null:
		printerr("cannot load ", room)
		quit(1)
		return
	root.add_child(scene.instantiate())

	var meta_path: String = "res://assets/interiors/%s.json" % room
	var meta: Dictionary = _read_json(meta_path)

	await process_frame

	var aabb: AABB = _bounds(root)
	var centre: Vector3 = aabb.get_center()
	var span: float = maxf(aabb.size.x, aabb.size.z)

	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.035, 0.042, 0.055)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.60, 0.63, 0.70)
	env.ambient_light_energy = 0.65
	env.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	env.ssao_enabled = true
	var we := WorldEnvironment.new()
	we.environment = env
	root.add_child(we)

	# One omni per ceiling fitting, mirroring build_room.py's area panels.
	var lights: Array = meta.get("lights", [])
	var placed: int = 0
	for entry: Variant in lights:
		var l: Dictionary = entry
		var nm: String = l.get("name", "")
		if not nm.begins_with("down_"):
			continue
		var loc: Array = l["loc"]
		var omni := OmniLight3D.new()
		omni.position = Vector3(float(loc[0]), float(loc[2]) - 0.12, -float(loc[1]))
		omni.omni_range = 9.0
		omni.light_energy = 2.2
		omni.light_color = Color(1.0, 0.93, 0.84)
		root.add_child(omni)
		placed += 1

	var sun := DirectionalLight3D.new()
	sun.light_energy = 0.25
	sun.rotation_degrees = Vector3(-60.0, 25.0, 0.0)
	root.add_child(sun)

	var cam := Camera3D.new()
	var hero: Variant = meta.get("hero_cam")
	if hero != null:
		var h: Dictionary = hero
		var loc: Array = h["loc"]
		# forward/up are precomputed in Godot space by extract_rooms.py, because
		# Basis.from_euler defaults to YXZ order and Blender uses XYZ.
		var f: Array = h["forward"]
		var eye := Vector3(float(loc[0]), float(loc[2]), -float(loc[1]))
		var fwd := Vector3(float(f[0]), float(f[1]), float(f[2]))
		cam.look_at_from_position(eye, eye + fwd, Vector3.UP)
		var lens_mm: float = float(h.get("lens_mm", 22.0))
		# Blender: sensor 36 mm across, horizontal FOV. Godot fov is vertical.
		var hfov: float = 2.0 * atan(18.0 / lens_mm) * 180.0 / PI
		var aspect: float = 1600.0 / 900.0
		cam.fov = 2.0 * atan(tan(deg_to_rad(hfov * 0.5)) / aspect) * 180.0 / PI
	else:
		cam.look_at_from_position(
			Vector3(centre.x - span * 0.30, 1.62, centre.z + span * 0.34),
			Vector3(centre.x, 1.2, centre.z), Vector3.UP)
		cam.fov = 78.0
	cam.current = true
	root.add_child(cam)

	for i: int in range(8):
		await process_frame

	var img: Image = root.get_viewport().get_texture().get_image()
	img.save_png(out_path)
	print("wrote ", out_path, " ", img.get_width(), "x", img.get_height(),
		" room=", room, " lights=", placed, " bounds=", aabb)
	quit(0)


func _read_json(path: String) -> Dictionary:
	if not FileAccess.file_exists(path):
		return {}
	var txt: String = FileAccess.get_file_as_string(path)
	var parsed: Variant = JSON.parse_string(txt)
	if parsed is Dictionary:
		return parsed
	return {}


func _bounds(n: Node) -> AABB:
	var out := AABB()
	var first := true
	for mi: MeshInstance3D in _meshes(n):
		var b: AABB = mi.global_transform * mi.get_aabb()
		if first:
			out = b
			first = false
		else:
			out = out.merge(b)
	return out


func _meshes(n: Node) -> Array[MeshInstance3D]:
	var out: Array[MeshInstance3D] = []
	if n is MeshInstance3D:
		out.append(n)
	for c: Node in n.get_children():
		out.append_array(_meshes(c))
	return out