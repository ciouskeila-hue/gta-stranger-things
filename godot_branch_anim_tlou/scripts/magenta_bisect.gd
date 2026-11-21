extends SceneTree
## What draws the purple ellipses on the road?
##
## Previous probes eliminated every mesh in the scene: purple_probe found 0
## magenta-ish instance colours and no multi/box mesh with a magenta material.
## That leaves two candidates - the baked map art under the whole town
## ("Ground"), and the 858 translucent water quads laid at y=0.05.
##
## The map art is only 8 px per metre, so one 3 m blob in the atlas fills half
## the screen when the camera is 2 m off the tarmac. That makes "the art has no
## ellipses" hard to judge from a third-person shot, so this probe takes FOUR
## straight-down shots of the same spot, each with one layer hidden, plus one
## pure-ground shot with no water, no props, no buildings and no trees.
##
## Run windowed (Vulkan): --headless draws nothing.

const OUT := "res://shots/magenta"


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	for i in 90:
		await process_frame

	var focus: Vector3 = _focus(main)
	print("focus=", focus)
	print("layers: ", _names(main))

	var we: WorldEnvironment = main.get("env_node") as WorldEnvironment
	if we and we.environment:
		we.environment.fog_enabled = false

	var pcam: Camera3D = main.get("camera") as Camera3D
	if pcam:
		pcam.current = false

	var cam := Camera3D.new()
	cam.fov = 60.0
	cam.far = 4000.0
	root.add_child(cam)
	cam.current = true
	cam.global_position = focus + Vector3(0, 26.0, 0.001)
	cam.look_at(focus, Vector3.FORWARD)

	await _shoot(cam, "a_all")
	_set_hidden(main, ["Water"], true)
	await _shoot(cam, "b_no_water")
	_set_hidden(main, ["Props"], true)
	await _shoot(cam, "c_no_props")
	_set_hidden(main, ["Buildings", "Forest"], true)
	await _shoot(cam, "d_ground_only")

	quit(0)


func _shoot(cam: Camera3D, tag: String) -> void:
	for i in 12:
		await process_frame
	var img: Image = root.get_texture().get_image()
	img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
	print("shot ", tag, " ", img.get_width(), "x", img.get_height())


func _focus(n: Node) -> Vector3:
	if n is Player:
		return (n as Node3D).global_position
	for c in n.get_children():
		var p := _focus(c)
		if p != Vector3.INF:
			return p
	return Vector3.INF


func _names(n: Node, depth: int = 0) -> Array:
	var out: Array = []
	if depth > 2:
		return out
	for c in n.get_children():
		if c is Node3D:
			out.append(c.name)
			out.append_array(_names(c, depth + 1))
	return out


func _set_hidden(n: Node, names: Array, hidden: bool = true) -> void:
	for c in n.get_children():
		if c is Node3D and names.has(String(c.name)):
			(c as Node3D).visible = not hidden
		_set_hidden(c, names, hidden)
