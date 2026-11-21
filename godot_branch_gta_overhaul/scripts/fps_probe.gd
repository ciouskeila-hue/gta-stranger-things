extends SceneTree
## The live window showed an orange "12" in the corner. If that is the frame
## rate readout, the game is running at 12 fps and is unplayable — so measure it
## in the real main scene, at the real window size, with the real settings,
## before trying to optimise anything.

const SECONDS := 6.0


func _initialize() -> void:
	var ps: PackedScene = load("res://scenes/main.tscn")
	var main: Node3D = ps.instantiate()
	get_root().add_child(main)

	# Vsync off, or every number is pinned to the display refresh.
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
	var size := DisplayServer.window_get_size()
	print("window=%s  msaa=%d  shadow=%d" % [
		str(size), get_root().msaa_3d,
		ProjectSettings.get_setting("rendering/lights_and_shadows/directional_shadow/size")])

	for i in 90:
		await process_frame
	print("warm, engine fps=%d" % Engine.get_frames_per_second())

	# Steady-state average, plus the worst frame — an average of 30 with spikes
	# to 120 still feels bad, so both are reported.
	var t0 := Time.get_ticks_usec()
	var frames := 0
	var worst := 0.0
	var last := Time.get_ticks_usec()
	var samples: Array[float] = []
	while Time.get_ticks_usec() - t0 < int(SECONDS * 1_000_000.0):
		await process_frame
		var now := Time.get_ticks_usec()
		var dt := float(now - last) / 1000.0
		last = now
		frames += 1
		worst = maxf(worst, dt)
		if frames > 10:
			samples.append(dt)
	samples.sort()
	var avg := float(Time.get_ticks_usec() - t0) / 1000.0 / maxf(1.0, float(frames))
	var p50: float = samples[int(samples.size() * 0.5)] if samples.size() > 0 else 0.0
	var p95: float = samples[int(samples.size() * 0.95)] if samples.size() > 0 else 0.0
	print("avg %.1f ms (%.1f fps)  p50 %.1f  p95 %.1f  worst %.1f" % [
		avg, 1000.0 / avg, p50, p95, worst])
	print("engine reports %d fps" % Engine.get_frames_per_second())
	quit()