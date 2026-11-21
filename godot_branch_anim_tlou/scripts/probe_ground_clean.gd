extends SceneTree
## Straight-down overview of the town after the portal-marker cleanup, so the
## ground can be judged without a single purple disc in the way.
##
## The atlas used to carry the original game's map-screen portal markers: five
## discs of violet ring painted on the road at ~20 m across. They were removed
## by tools/remove_markers.py. This probe exists to confirm, in the actual
## renderer rather than in a crop of the PNG, that the town floor is clean.
##
## Progress is appended to shots/magenta/probe_log.txt and flushed on every
## line. Redirected stdout is block-buffered, so when this probe stalls there is
## otherwise no way to tell which stage it died in.
##
## Run windowed (Vulkan): --headless draws nothing.

const OUT := "res://shots/magenta"
var _log: FileAccess


func _say(s: String) -> void:
	print(s)
	if _log:
		_log.store_line(s)
		_log.flush()


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	_log = FileAccess.open(ProjectSettings.globalize_path(OUT.path_join("probe_log.txt")),
			FileAccess.WRITE)
	_say("START")

	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	_say("INSTANTIATED")
	root.add_child(main)
	_say("ADDED")
	for i in 90:
		await process_frame
	_say("FRAMES_DONE")

	var focus: Vector3 = _focus(main)
	if focus == Vector3.INF:
		_say("NO PLAYER")
		quit(1)
		return
	_say("focus=%s" % str(focus))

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
	cam.global_position = focus + Vector3(0, 60.0, 0.001)
	cam.look_at(focus, Vector3.FORWARD)

	var hud := main.get("hud") as CanvasLayer
	if hud:
		hud.visible = false

	for i in 14:
		await process_frame
	var img: Image = root.get_texture().get_image()
	img.save_png(ProjectSettings.globalize_path(OUT.path_join("game_ground_clean.png")))
	_say("SHOT %d x %d" % [img.get_width(), img.get_height()])

	# A second shot of the cluster the discs used to sit on, from 26 m up,
	# matching the bisect probe so the two can be compared directly.
	cam.global_position = Vector3(-84.0, 26.0, 1.0)
	cam.look_at(Vector3(-84.0, 0.0, 0.0), Vector3.FORWARD)
	for i in 12:
		await process_frame
	var img2: Image = root.get_texture().get_image()
	img2.save_png(ProjectSettings.globalize_path(OUT.path_join("game_cluster_clean.png")))
	_say("SHOT2 %d x %d" % [img2.get_width(), img2.get_height()])

	_say("DONE")
	quit(0)


func _focus(n: Node) -> Vector3:
	if n is Player:
		return (n as Node3D).global_position
	for c in n.get_children():
		var p := _focus(c)
		if p != Vector3.INF:
			return p
	return Vector3.INF