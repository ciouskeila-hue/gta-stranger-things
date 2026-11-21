extends SceneTree
## At the ladder's floor the frame is still ~60 ms, and the remaining cost is
## raw drawing. Shadows are the one part of that which has a real per-frame knob
## left: `directional_shadow_max_distance` is a genuine DirectionalLight3D property
## (unlike shadow size), and 160 m of shadow cascade on an integrated GPU is a lot.
##
## Measure, at the ladder's floor, what each shadow setting actually buys:
##   * current 2 splits at 160 m
##   * 1 split at 160 m
##   * 1 split at 60 m
##   * shadows off entirely
##
## Then the last tier can be chosen on evidence instead of "shadows look nice".

const REPS := 3
const SAMPLE := 3.0


func _initialize() -> void:
	var ps: PackedScene = load("res://scenes/main.tscn")
	var main := ps.instantiate()
	get_root().add_child(main)
	await process_frame
	await process_frame
	await process_frame
	main.set_process(false)
	get_root().scaling_3d_mode = 1
	main._res_scale = 0.45
	main._quality_tier = 2       # SSAO already off: measure shadows in isolation
	main._apply_quality_tier()
	Input.action_press("move_forward")

	var states := [
		{"n": "2 split 160m", "split": 1, "dist": 160.0, "on": true},
		{"n": "1 split 160m", "split": 0, "dist": 160.0, "on": true},
		{"n": "1 split  90m", "split": 0, "dist": 90.0, "on": true},
		{"n": "1 split  50m", "split": 0, "dist": 50.0, "on": true},
		{"n": "shadows off", "split": 0, "dist": 50.0, "on": false},
	]
	var samples := {}
	for st in states:
		samples[String(st["n"])] = [] as Array[float]

	for r in range(REPS):
		for st in states:
			var l: DirectionalLight3D = main.sun
			l.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS \
				if int(st["split"]) == 1 else DirectionalLight3D.SHADOW_ORTHOGONAL
			l.directional_shadow_max_distance = float(st["dist"])
			l.shadow_enabled = bool(st["on"])
			var t_settle := Time.get_ticks_msec()
			while (Time.get_ticks_msec() - t_settle) / 1000.0 < 1.2:
				await process_frame
			var dts: Array[float] = []
			var t0 := Time.get_ticks_msec()
			while (Time.get_ticks_msec() - t0) / 1000.0 < SAMPLE:
				await process_frame
				dts.append(get_root().get_process_delta_time())
			dts.sort()
			if not dts.is_empty():
				(samples[String(st["n"])] as Array[float]).append(
					dts[dts.size() / 2] * 1000.0)

	Input.action_release("move_forward")
	print("=== shadow cost at the ladder floor (scale 0.45, SSAO off) ===")
	print("  %-16s %-24s %-10s %-8s" % ["setting", "samples", "median", "fps"])
	for st in states:
		var arr: Array[float] = samples[String(st["n"])]
		var csv := ""
		for v in arr:
			csv += "%.0f " % v
		var s := arr.duplicate()
		s.sort()
		var med: float = 0.0
		if not s.is_empty():
			med = s[s.size() / 2]
		print("  %-16s %-24s %-10.2f %-8.1f" % [String(st["n"]), csv, med,
			1000.0 / maxf(med, 0.001)])
	quit()