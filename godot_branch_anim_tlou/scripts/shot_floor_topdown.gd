extends SceneTree
## Render each room's floor surface top-down, using the UVs and texture exactly
## as the GLB imported them, and report whether the result is checkered.
##
##   godot --path <proj> --script res://scripts/shot_floor_topdown.gd -- <Room> <out.png>
##
## The room's own hero camera can sit inside geometry (Melvalds does), so this
## isolates the thing being verified: the floor surface's mesh arrays and its
## material, drawn orthographically from above. A flat render means the albedo
## texture is not reaching the surface or the UVs collapsed.

func _init() -> void:
	var args: PackedStringArray = OS.get_cmdline_user_args()
	var room: String = args[0] if args.size() > 0 else "GroceryStore_Room_01"
	var out_path: String = args[1] if args.size() > 1 else "res://shots/floor_top.png"

	var scene: PackedScene = load("res://assets/interiors/%s.glb" % room)
	if scene == null:
		printerr("cannot load ", room)
		quit(1)
		return
	var inst: Node = scene.instantiate()
	root.add_child(inst)

	await process_frame

	# Find the floor surface and lift it into a standalone MeshInstance3D.
	var floor_mesh: ArrayMesh = null
	var floor_mat: Material = null
	for mi: MeshInstance3D in _meshes(inst):
		if mi.mesh == null:
			continue
		for s: int in range(mi.mesh.get_surface_count()):
			var mat: Material = mi.mesh.surface_get_material(s)
			if mat == null or mat.resource_name != "floor":
				continue
			floor_mesh = ArrayMesh.new()
			var arrays: Array = mi.mesh.surface_get_arrays(s)
			floor_mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arrays)
			floor_mat = mat
	if floor_mesh == null:
		printerr("no floor surface in ", room)
		quit(1)
		return

	# Hide everything, then show only the isolated floor.
	for mi: MeshInstance3D in _meshes(inst):
		mi.visible = false
	var holder := MeshInstance3D.new()
	holder.mesh = floor_mesh
	holder.material_override = floor_mat
	root.add_child(holder)

	await process_frame

	var aabb: AABB = holder.get_aabb()
	var centre: Vector3 = aabb.get_center()
	var span: float = maxf(aabb.size.x, aabb.size.z) * 0.52

	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(1, 0, 1)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(1, 1, 1)
	env.ambient_light_energy = 1.0
	env.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	var we := WorldEnvironment.new()
	we.environment = env
	root.add_child(we)

	var cam := Camera3D.new()
	cam.projection = Camera3D.PROJECTION_ORTHOGONAL
	cam.size = span * 2.0
	# Look straight down; the floor's top face is +Y.
	cam.look_at_from_position(centre + Vector3(0, 5.0, 0), centre, Vector3.FORWARD)
	cam.current = true
	root.add_child(cam)

	for i: int in range(8):
		await process_frame

	var img: Image = root.get_viewport().get_texture().get_image()
	if img.is_compressed():
		img.decompress()
	img.save_png(out_path)

	# Count distinct colours in the central band: a working checker has two
	# solid colours plus antialiased edges; a broken texture has one.
	var seen: Dictionary = {}
	for y: int in range(img.get_height() / 3, 2 * img.get_height() / 3, 3):
		for x: int in range(img.get_width() / 3, 2 * img.get_width() / 3, 3):
			var c: Color = img.get_pixel(x, y)
			seen[Vector3i(int(c.r * 255.0), int(c.g * 255.0), int(c.b * 255.0))] = true
	print("wrote ", out_path, " room=", room, " distinct=", seen.size(),
		" aabb=", aabb)
	quit(0)


func _meshes(n: Node) -> Array[MeshInstance3D]:
	var out: Array[MeshInstance3D] = []
	if n is MeshInstance3D:
		out.append(n)
	for c: Node in n.get_children():
		out.append_array(_meshes(c))
	return out