extends SceneTree
## Runs the real game scene for a while and reports frame times. Headless has no
## renderer, so this must be run windowed; it writes numbers to a log either way.

const SECONDS := 8.0

var _main: Node3D


func _initialize() -> void:
	var ps: PackedScene = load("res://scenes/main.tscn")
	_main = ps.instantiate()
	get_root().add_child(_main)
	await process_frame
	await process_frame

	var frames := 0
	var worst := 0.0
	var total := 0.0
	var buckets: Array[float] = []
	var t0 := Time.get_ticks_msec()
	while true:
		await process_frame
		var dt := get_root().get_process_delta_time()
		if frames > 30:                 # skip the first second of loading
			total += dt
			worst = maxf(worst, dt)
			buckets.append(dt)
		frames += 1
		if (Time.get_ticks_msec() - t0) / 1000.0 > SECONDS:
			break

	buckets.sort()
	var n := buckets.size()
	var avg := total / maxf(1.0, float(n))
	print("frames=%d  avg=%.1f fps (%.2f ms)  worst=%.1f ms" % [
		n, 1.0 / avg, avg * 1000.0, worst * 1000.0])
	if n > 0:
		print("  p50=%.1f ms  p90=%.1f ms  p99=%.1f ms" % [
			buckets[n / 2] * 1000.0, buckets[int(n * 0.9)] * 1000.0,
			buckets[mini(n - 1, int(n * 0.99))] * 1000.0])
	print("  draw_items=%d  nodes=%d" % [
		RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME),
		Performance.get_monitor(Performance.OBJECT_NODE_COUNT)])
	quit()