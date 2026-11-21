extends SceneTree
## The controller settles at scale 0.45 / tier 2 but its EMA reads 63.5 ms, while
## a forced measurement of that exact state read 55 ms. Since the controller's EMA
## is an exponential average over the WHOLE run, it carries the expensive first
## seconds (shader compilation, house streaming) forever — at a 0.5 s time
## constant and 143 frames it should have washed out, so check whether it is
## actually the tail or whether the EMA is not decaying as intended.
##
## Reports the EMA and the instantaneous tail separately, after the ladder has
## stopped moving, so convergence is judged on what the player experiences.

const RUN := 26.0


func _initialize() -> void:
	var ps: PackedScene = load("res://scenes/main.tscn")
	var main := ps.instantiate()
	get_root().add_child(main)
	await process_frame
	await process_frame
	Input.action_press("move_forward")

	var t0 := Time.get_ticks_msec()
	var settled_at := -1.0
	var last_state := ""
	while true:
		await process_frame
		var st := "%.2f/%d" % [get_root().scaling_3d_scale, main._quality_tier]
		if st != last_state:
			last_state = st
		elif settled_at < 0.0 and (Time.get_ticks_msec() - t0) / 1000.0 > 6.0:
			settled_at = (Time.get_ticks_msec() - t0) / 1000.0
		if (Time.get_ticks_msec() - t0) / 1000.0 > RUN:
			break

	# Tail: the last 5 seconds only, which is what a player actually sees once the
	# ladder has stopped.
	var dts: Array[float] = []
	var t_tail := Time.get_ticks_msec()
	while (Time.get_ticks_msec() - t_tail) / 1000.0 < 5.0:
		await process_frame
		dts.append(get_root().get_process_delta_time())
	Input.action_release("move_forward")
	dts.sort()

	print("=== convergence ===")
	print("  final state scale=%.2f tier=%d" % [
		get_root().scaling_3d_scale, main._quality_tier])
	print("  controller ema=%.2f ms   budget=%.1f ms" % [main._res_ema, main.RES_BUDGET_MS])
	var n := dts.size()
	if n > 0:
		print("  tail 5 s: p50=%.2f ms (%.1f fps)  p95=%.2f ms  worst=%.2f ms" % [
			dts[n / 2] * 1000.0, 1000.0 / maxf(dts[n / 2] * 1000.0, 0.001),
			dts[int(n * 0.95)] * 1000.0, dts[n - 1] * 1000.0])
		var hitches := 0
		var p50 := dts[n / 2] * 1000.0
		for d in dts:
			if d * 1000.0 > p50 * 1.5:
				hitches += 1
		print("  hitches (>1.5x p50) = %d of %d" % [hitches, n])
		var spread := dts[int(n * 0.95)] / dts[n / 2]
		print("  pacing spread p95/p50 = %.3f  %s" % [spread,
			"SMOOTH" if spread < 1.25 else "JUDDER"])
	quit()