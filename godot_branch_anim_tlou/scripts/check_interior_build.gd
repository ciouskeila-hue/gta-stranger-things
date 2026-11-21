extends SceneTree
## Verify the procedural builder: build a room, count geometry, check the spawn
## transform points into the room, and render it for a visual check.
##   godot --path <proj> --script res://scripts/check_interior_build.gd -- <Room> <out.png>

const Defs := preload("res://scripts/interior_defs.gd")

var failures: int = 0


func check(cond: bool, msg: String) -> void:
	if cond:
		print("  ok   ", msg)
	else:
		failures += 1
		print("  FAIL ", msg)


func _init() -> void:
	var args: PackedStringArray = OS.get_cmdline_user_args()
	var room: String = args[0] if args.size() > 0 else "Arcade_Room_00"
	var out_path: String = args[1] if args.size() > 1 else ""

	print("procedural build test: ", room)
	var holder := Node3D.new()
	root.add_child(holder)
	var built: Node3D = Defs.build_into(holder, room)
	# global transforms are identity until the nodes are inside the tree, which
	# would make every AABB measurement read as centred on the origin.
	await process_frame
	check(built != null, "build_into returned a node")
	check(built.get_child_count() > 20,
		"built %d child nodes" % built.get_child_count())

	var meshes: Array[MeshInstance3D] = []
	_collect(built, meshes)
	check(meshes.size() > 20, "has %d mesh children" % meshes.size())
	var lights: int = 0
	for c: Node in built.get_children():
		if c is OmniLight3D:
			lights += 1
	check(lights > 0, "has %d ceiling lights" % lights)
	check(meshes.size() + lights == built.get_child_count(),
		"children are meshes (%d) + lights (%d)" % [meshes.size(), lights])

	var aabb := AABB()
	var first := true
	var emissive: int = 0
	for mi: MeshInstance3D in meshes:
		var b: AABB = mi.global_transform * mi.get_aabb()
		if first:
			aabb = b
			first = false
		else:
			aabb = aabb.merge(b)
		var mat: StandardMaterial3D = (mi.mesh as BoxMesh).material as StandardMaterial3D
		if mat != null and mat.emission_enabled:
			emissive += 1
	check(emissive > 0, "has %d emissive parts" % emissive)

	var want_w: float = float(Defs.ROOMS[room]["width"])
	var want_d: float = float(Defs.ROOMS[room]["depth"])
	var want_h: float = float(Defs.ROOMS[room]["height"])
	check(absf(aabb.size.x - want_w) < 0.6,
		"width %.2f ~ %.2f" % [aabb.size.x, want_w])
	check(absf(aabb.size.z - want_d) < 0.6,
		"depth %.2f ~ %.2f" % [aabb.size.z, want_d])
	check(absf(aabb.size.y - want_h) < 0.6,
		"height %.2f ~ %.2f" % [aabb.size.y, want_h])
	check(absf(aabb.position.y) < 0.05, "floor sits at y=0 (pos.y=%.3f)" % aabb.position.y)

	# spawn: inside the footprint, at eye height, aimed at the room
	var xf: Transform3D = Defs.spawn_of(room)
	var centre := Vector3(aabb.position.x + aabb.size.x * 0.5, 0.0,
		aabb.position.z + aabb.size.z * 0.5)
	check(xf.origin.y > 1.4 and xf.origin.y < 1.8,
		"spawn eye height %.2f" % xf.origin.y)
	check(absf(xf.origin.x - centre.x) < want_w * 0.5 + 0.1
		and absf(xf.origin.z - centre.z) < want_d * 0.5 + 0.1,
		"spawn inside footprint %s" % xf.origin)
	var fwd: Vector3 = -xf.basis.z
	check(absf(fwd.y) < 0.3, "spawn is level (fwd.y=%.3f)" % fwd.y)
	var to_centre := Vector3(centre.x - xf.origin.x, 0.0, centre.z - xf.origin.z)
	check(fwd.dot(to_centre.normalized()) > 0.25,
		"spawn faces into the room (dot=%.2f)" % fwd.dot(to_centre.normalized()))

	if out_path != "":
		await _render(xf, out_path)

	print("\n%s (%d failures)" % ["PASS" if failures == 0 else "FAIL", failures])
	quit(0 if failures == 0 else 1)


func _render(xf: Transform3D, out_path: String) -> void:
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

	var sun := DirectionalLight3D.new()
	sun.light_energy = 0.35
	sun.rotation_degrees = Vector3(-60.0, 25.0, 0.0)
	root.add_child(sun)

	var cam := Camera3D.new()
	cam.transform = xf
	cam.fov = 75.0
	cam.current = true
	root.add_child(cam)
	for i: int in range(8):
		await process_frame
	var img: Image = root.get_viewport().get_texture().get_image()
	img.save_png(out_path)
	print("  wrote ", out_path)


func _collect(n: Node, out: Array[MeshInstance3D]) -> void:
	if n is MeshInstance3D:
		out.append(n)
	for c: Node in n.get_children():
		_collect(c, out)