extends SceneTree
## Does the adaptive-resolution controller actually converge, or does it just look
## plausible in the source? Boot the real scene, run it long enough for the EMA to
## fill, and report the scale it settles on plus the frame time it ends at.
##
## Also checks the two failure modes a naive controller has:
##   * never moves (the EMA never crosses a threshold)
##   * oscillates (alternates every cooldown, which reads as visible pumping)
##
## Run windowed: with --headless there is no renderer and frame time is meaningless.

const SECONDS := 14.0


func _initialize() -> void:
	var ps: PackedScene = load("res://scenes/main.tscn")
	var main := ps.instantiate()
	get_root().add_child(main)
	await process_frame
	await process_frame

	Input.action_press("move_forward")
	var t0 := Time.get_ticks_msec()
	var dts: Array[float] = []
	var last_scale := -1.0
	var last_tier := -1
	var changes := 0
	var reversals := 0          # direction flips = the real signature of pumping
	var last_dir := 0
	var frames := 0
	while true:
		await process_frame
		frames += 1
		var scale_now: float = get_root().scaling_3d_scale
		var tier_now: int = main._quality_tier
		var moved := absf(scale_now - last_scale) > 0.001 or tier_now != last_tier
		if moved:
			changes += 1
			var dir_now := 0
			if tier_now != last_tier:
				dir_now = 1 if tier_now > last_tier else -1
			elif last_scale >= 0.0:
				dir_now = 1 if scale_now > last_scale else -1
			if dir_now != 0 and last_dir != 0 and dir_now != last_dir:
				reversals += 1
			if dir_now != 0:
				last_dir = dir_now
			print("  t=%5.2fs  scale=%.2f tier=%d" % [
				(Time.get_ticks_msec() - t0) / 1000.0, scale_now, tier_now])
			last_scale = scale_now
			last_tier = tier_now
		if (Time.get_ticks_msec() - t0) / 1000.0 > SECONDS:
			break
	Input.action_release("move_forward")

	dts.sort()
	print("=== adaptive quality ladder ===")
	print("  frames=%d  changes=%d  reversals=%d  final scale=%.2f tier=%d" % [
		frames, changes, reversals, get_root().scaling_3d_scale, main._quality_tier])
	print("  controller ema=%.2f ms  budget=%.1f ms" % [main._res_ema, main.RES_BUDGET_MS])
	print("  samples fed to controller=%d" % main._res_samples)
	var n := dts.size()
	if n > 0:
		print("  frame time p50=%.2f ms (%.1f fps)" % [dts[n / 2] * 1000.0,
			1000.0 / maxf(dts[n / 2] * 1000.0, 0.001)])
	var verdict := "OK"
	if changes == 0:
		verdict = "NEVER MOVED"
	elif reversals > 4:
		verdict = "PUMPING (visible)"
	print("  verdict: %s" % verdict)
	quit()