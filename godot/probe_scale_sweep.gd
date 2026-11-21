extends SceneTree
## The resolution-scaling measurements disagree with each other: one run showed
## scale 0.55 costing the same as 1.00, another showed 0.60 saving 44 ms. On a
## shared-memory integrated GPU that variance is expected, and it means no single
## reading can pick the floor of the ladder.
##
## So measure the way you separate a real effect from drift: INTERLEAVE the
## configurations (A,B,A,B,...) rather than running each in one block. If the
## ordering is the cause of the earlier spread, interleaving removes it; if the
## difference is real, it survives. Report every sample, not just the median, so
## the spread is visible instead of summarised away.

const REPS := 4
const SAMPLE := 3.5


func _initialize() -> void:
	var ps: PackedScene = load("res://scenes/main.tscn")
	var main := ps.instantiate()
	get_root().add_child(main)
	await process_frame
	await process_frame
	await process_frame
	main.set_process(false)
	get_root().scaling_3d_mode = 1     # FSR, the shipping mode
	Input.action_press("move_forward")

	var scales := [1.0, 0.80, 0.60, 0.45]
	var samples := {}
	for s in scales:
		samples[str(s)] = [] as Array[float]

	for r in range(REPS):
		for s in scales:
			get_root().scaling_3d_scale = float(s)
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
				(samples[str(s)] as Array[float]).append(dts[dts.size() / 2] * 1000.0)

	Input.action_release("move_forward")
	print("=== interleaved scale sweep (median frame ms per rep) ===")
	print("  %-8s %-32s %-10s %-10s" % ["scale", "samples", "median", "min"])
	for s in scales:
		var arr: Array[float] = samples[str(s)]
		var csv := ""
		for v in arr:
			csv += "%.1f " % v
		var sorted := arr.duplicate()
		sorted.sort()
		var med: float = 0.0
		if not sorted.is_empty():
			med = sorted[sorted.size() / 2]
		print("  %-8.2f %-32s %-10.2f %-10.2f" % [float(s), csv, med,
			sorted[0] if not sorted.is_empty() else 0.0])
	quit()