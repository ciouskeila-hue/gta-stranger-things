extends SceneTree
## The ladder reaches tier 4 but the EMA still reads ~49.7 ms, while the original
## perf matrix measured 33 ms with everything off. One of those two numbers is
## measuring something else. This probe forces each tier explicitly, waits for
## the pipeline to settle, and reports the steady-state frame time per tier —
## the same methodology as probe_perf_matrix.gd, applied to the ladder's states.
##
## If tier 4 here is far below 33 ms then the ladder is fine and the 49.7 ms was
## a transient. If tier 4 is ~49 ms then something in the ladder is not actually
## taking effect, and the per-tier numbers will say which step is dead.

## Longer than feels necessary on purpose. On this machine a single 3 s window is
## not enough to separate two configurations that differ by a few ms — the same
## ladder measured -18.9/-39.4 ms in one run and +4.2/-0.4 ms in the next. At
## ~7.5 fps a 6 s window is only ~45 frames, so the budget is wall-clock frames,
## not throughput; anything shorter is sampling noise.
const SETTLE := 2.0
const SAMPLE := 6.0


func _initialize() -> void:
	var ps: PackedScene = load("res://scenes/main.tscn")
	var main := ps.instantiate()
	get_root().add_child(main)
	await process_frame
	await process_frame
	await process_frame

	# Do not let the controller move underneath the measurement.
	main.set_process(false)
	Input.action_press("move_forward")

	print("=== forced tier steady state ===")
	print("  %-6s %-8s %-10s %-9s %-9s %-9s" % [
		"tier", "scale", "frame ms", "ssao", "ssil", "fog"])
	var results: Array = []
	for tier in range(0, 5):
		main._quality_tier = tier
		# Pin the scale too. `_apply_quality_tier()` writes `_res_scale` into the
		# root's scale, and with the controller disabled `_res_scale` stays at its
		# initial 1.0 — so measuring "the tier at full resolution" measures a state
		# the running game never occupies (the ladder always leaves scale well below
		# 1.0 before it climbs tiers). Two of the five tiers measured a 4 ms
		# difference that way, which is inside this machine's noise.
		main._res_scale = 0.55
		main._apply_quality_tier()
		# Settle: shader variants and the pipeline need frames after a change.
		var t_settle := Time.get_ticks_msec()
		while (Time.get_ticks_msec() - t_settle) / 1000.0 < SETTLE:
			await process_frame
		var dts: Array[float] = []
		var t0 := Time.get_ticks_msec()
		while (Time.get_ticks_msec() - t0) / 1000.0 < SAMPLE:
			await process_frame
			dts.append(get_root().get_process_delta_time())
		dts.sort()
		var med: float = 0.0
		if not dts.is_empty():
			med = dts[dts.size() / 2] * 1000.0
		var env: Environment = (main.env_node as WorldEnvironment).environment
		print("  %-6d %-8.2f %-10.2f %-9s %-9s %-9s" % [
			tier, get_root().scaling_3d_scale, med,
			str(env.ssao_enabled), str(env.ssil_enabled), str(env.fog_enabled)])
		results.append([tier, med])

	Input.action_release("move_forward")
	print("--- deltas between consecutive tiers ---")
	for i in range(1, results.size()):
		var prev: float = float(results[i - 1][1])
		var cur: float = float(results[i][1])
		print("  tier %d -> %d : %+.2f ms" % [int(results[i - 1][0]),
			int(results[i][0]), cur - prev])
	quit()