extends SceneTree
## Measures frame time under a few quality settings to find what costs 118 ms on
## an Intel UHD 620. Each variant runs for ~2.5 s after warm-up.

var _main: Node3D


func _initialize() -> void:
	var ps: PackedScene = load("res://scenes/main.tscn")
	_main = ps.instantiate()
	get_root().add_child(_main)
	for i in 40:
		await process_frame

	# Vsync pins the frame time to the display's refresh (33.3 ms here), which
	# hides every measurement below it. Off for the whole matrix.
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)

	var vp := get_root()
	await _run("baseline", func(): pass)

	vp.msaa_3d = Viewport.MSAA_DISABLED
	await _run("no_msaa", func(): pass)

	var sun: DirectionalLight3D = _main.get_node_or_null("Sun")
	if sun:
		sun.shadow_enabled = false
	await _run("no_msaa_no_shadow", func(): pass)

	var forest: Node = _main.world.get_node_or_null("World/Forest")
	if forest == null:
		forest = _find(_main.world, "Forest")
	if forest:
		forest.visible = false
	await _run("no_msaa_no_shadow_no_forest", func(): pass)

	var ground := _find(_main.world, "Ground")
	if ground:
		ground.visible = false
	await _run("no_ground", func(): pass)

	if ground:
		ground.visible = true
	var buildings := _find(_main.world, "Buildings")
	if buildings:
		buildings.visible = false
	await _run("no_ground_no_buildings", func(): pass)
	quit()


func _find(n: Node, name: String) -> Node:
	if n.name == name:
		return n
	for c in n.get_children():
		var r := _find(c, name)
		if r:
			return r
	return null


func _run(tag: String, _f: Callable) -> void:
	for i in 6:
		await process_frame
	var t0 := Time.get_ticks_usec()
	var frames := 0
	while Time.get_ticks_usec() - t0 < 2_500_000:
		await process_frame
		frames += 1
	var ms := float(Time.get_ticks_usec() - t0) / 1000.0 / maxf(1.0, float(frames))
	print("%-32s %6.1f ms  %.1f fps" % [tag, ms, 1000.0 / ms])