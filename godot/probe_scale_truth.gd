extends SceneTree
## Two probes disagree about what resolution scaling costs. probe_perf_matrix.gd
## measured 57.7 ms at scale 0.6; probe_ladder_effect.gd measured 110-131 ms at
## 0.55. Roughly a 2x disagreement, which means one of them is not measuring the
## scale it prints. Find out which, by reading back what the renderer ACTUALLY
## uses rather than what the property says it should.
##
## Checks, in order:
##   1. does setting root.scaling_3d_scale stick, or is it reset each frame by
##      something else (fsr / a project setting override)?
##   2. does enabling FSR (scaling_3d_mode) change the measured cost, i.e. is the
##      mode part of the discrepancy?

const SAMPLE := 5.0


func _initialize() -> void:
	var ps: PackedScene = load("res://scenes/main.tscn")
	var main := ps.instantiate()
	get_root().add_child(main)
	await process_frame
	await process_frame
	await process_frame
	# Take the controller out of the picture entirely.
	main.set_process(false)

	print("=== what the settings say ===")
	print("  ProjectSettings scaling_3d/scale  = %s" % str(
		ProjectSettings.get_setting("rendering/scaling_3d/scale")))
	print("  ProjectSettings scaling_3d/mode   = %s" % str(
		ProjectSettings.get_setting("rendering/scaling_3d/mode")))
	print("  root.scaling_3d_scale (before)   = %.3f" % get_root().scaling_3d_scale)
	print("  root.scaling_3d_mode             = %d" % get_root().scaling_3d_mode)

# Order matters here: start from BILINEAR so the very first config is also a
	# clean test of "is FSR what breaks scaling". Set `mode` explicitly on every
	# row rather than leaving -1, so no row inherits the previous row's mode.
	for cfg in [
		{"name": "BILINEAR scale 1.00", "scale": 1.0, "mode": 0},
		{"name": "BILINEAR scale 0.60", "scale": 0.60, "mode": 0},
		{"name": "BILINEAR scale 0.40", "scale": 0.40, "mode": 0},
		{"name": "FSR1 scale 1.00", "scale": 1.0, "mode": 1},
		{"name": "FSR1 scale 0.60", "scale": 0.60, "mode": 1},
		{"name": "FSR1 scale 0.40", "scale": 0.40, "mode": 1},
	]:
		if int(cfg["mode"]) >= 0:
			get_root().scaling_3d_mode = int(cfg["mode"])
		get_root().scaling_3d_scale = float(cfg["scale"])
		var t_settle := Time.get_ticks_msec()
		while (Time.get_ticks_msec() - t_settle) / 1000.0 < 1.5:
			await process_frame
		# Read the value BACK after settling: if something resets it every frame,
		# the number we asked for and the number in force are different.
		var actual := get_root().scaling_3d_scale
		var dts: Array[float] = []
		var t0 := Time.get_ticks_msec()
		while (Time.get_ticks_msec() - t0) / 1000.0 < SAMPLE:
			await process_frame
			dts.append(get_root().get_process_delta_time())
		dts.sort()
		var med: float = 0.0
		if not dts.is_empty():
			med = dts[dts.size() / 2] * 1000.0
		print("  %-26s asked=%.2f actual=%.2f  %.2f ms  (%.1f fps)  viewport=%s" % [
			String(cfg["name"]), float(cfg["scale"]), actual, med,
			1000.0 / maxf(med, 0.001),
			str(get_root().get_visible_rect().size)])
	quit()