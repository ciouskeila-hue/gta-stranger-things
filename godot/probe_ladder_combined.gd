extends SceneTree
## Two levers were measured separately: resolution (interleaved sweep) and the
## post chain (perf matrix). The ladder combines them, so measure the COMBINATION,
## which neither earlier probe did — a tier was measured at scale 1.00 in one run
## and at scale 0.55 in another, never as the actual ladder state.
##
## Each row is a ladder state as the game would reach it: scale lowered first,
## effects given up after. Reports the best achievable frame time and which
## single step is buying the most.
##
## Interleaved and repeated, same as probe_scale_sweep.gd, because this machine
## drifts 20-30% between blocks.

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
	Input.action_press("move_forward")

	# The ladder as it actually runs: resolution floor reached BEFORE any effect
	# is dropped, so tier N always implies scale 0.55.
	var states := [
		{"n": "t0 scale1.00", "scale": 1.00, "tier": 0},
		{"n": "t0 scale0.55", "scale": 0.55, "tier": 0},
		{"n": "t1 scale0.55 -ssil", "scale": 0.55, "tier": 1},
		{"n": "t2 scale0.55 -ssao", "scale": 0.55, "tier": 2},
		{"n": "t3 scale0.55 -split", "scale": 0.55, "tier": 3},
		{"n": "t4 scale0.55 -fog", "scale": 0.55, "tier": 4},
		{"n": "t4 scale0.45", "scale": 0.45, "tier": 4},
	]
	var samples := {}
	for st in states:
		samples[String(st["n"])] = [] as Array[float]

	for r in range(REPS):
		for st in states:
			main._res_scale = float(st["scale"])
			main._quality_tier = int(st["tier"])
			main._apply_quality_tier()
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
	print("=== combined ladder states ===")
	print("  %-22s %-26s %-10s %-8s" % ["state", "samples", "median ms", "fps"])
	var done: Array = []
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
		done.append([String(st["n"]), med])
		print("  %-22s %-26s %-10.2f %-8.1f" % [String(st["n"]), csv, med,
			1000.0 / maxf(med, 0.001)])
	print("--- each step's contribution ---")
	for i in range(1, done.size()):
		var d: float = float(done[i][1]) - float(done[i - 1][1])
		print("  %-22s %+.2f ms" % [String(done[i][0]), d])
	quit()