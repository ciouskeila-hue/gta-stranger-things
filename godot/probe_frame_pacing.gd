extends SceneTree
## "Smooth" is not a rendering quality setting — it is frame pacing. So measure
## the actual distribution of frame times and of the hero's on-screen motion,
## not just the average.
##
## Reports:
##   fps p50/p95/worst        — the stutter tail, which is what the eye sees
##   frame interval spread    — p95/p50. Above ~1.15 means visible judder even if
##                              the average fps is fine
##   character step jitter    — the per-frame travel distance of the rig. A body
##                              moved in _physics_process but sampled in _process
##                              shows a repeating pattern here; with physics
##                              interpolation the steps become even.
##
## Run windowed (needs a renderer). Writes numbers to the log either way.

const SECONDS := 6.0


func _initialize() -> void:
	var ps: PackedScene = load("res://scenes/main.tscn")
	var main := ps.instantiate()
	get_root().add_child(main)
	await process_frame
	await process_frame

	var frames := 0
	var dts: Array[float] = []
	var steps: Array[float] = []
	var last := Vector3.ZERO
	var have_last := false
	# Push the hero forward so the motion samples are of a MOVING character —
	# a stationary rig cannot judder.
	Input.action_press("move_forward")
	var t0 := Time.get_ticks_msec()
	while true:
		await process_frame
		var dt: float = get_root().get_process_delta_time()
		frames += 1
		if frames > 10:
			dts.append(dt)
			var p: Vector3 = main.player.rig.global_position if main.player.rig else Vector3.ZERO
			if have_last:
				steps.append(last.distance_to(p))
			last = p
			have_last = true
		if (Time.get_ticks_msec() - t0) / 1000.0 > SECONDS:
			break
	Input.action_release("move_forward")

	print("total frames in %.1f s = %d" % [SECONDS, frames])
	dts.sort()
	var n := dts.size()
	if n == 0:
		print("no samples: the frame rate is below %.1f fps" % (45.0 / SECONDS))
	if n > 0:
		var p50 := dts[n / 2] * 1000.0
		var p95 := dts[int(n * 0.95)] * 1000.0
		var worst := dts[n - 1] * 1000.0
		print("frame time: p50=%.2f ms (%.1f fps)  p95=%.2f ms  worst=%.2f ms" % [
			p50, 1000.0 / p50, p95, worst])
		print("  pacing spread p95/p50 = %.3f   %s" % [
			p95 / p50, "SMOOTH" if p95 / p50 < 1.25 else "JUDDER"])
		# Count frames that are more than 1.5x the median — each one is a visible hitch.
		var hitches := 0
		for d in dts:
			if d * 1000.0 > p50 * 1.5:
				hitches += 1
		print("  hitches (>1.5x median) = %d of %d frames (%.1f%%)" % [
			hitches, n, 100.0 * float(hitches) / float(n)])

	steps.sort()
	var sn := steps.size()
	if sn > 4:
		var s50 := steps[sn / 2]
		var s95 := steps[int(sn * 0.95)]
		print("hero travel per frame: p50=%.4f m  p95=%.4f m  max=%.4f m" % [
			s50, s95, steps[sn - 1]])
		if s50 > 1e-5:
			print("  step spread p95/p50 = %.2f" % (s95 / s50))
	print("physics interpolate=%s  engine=%s" % [
		str(ProjectSettings.get_setting("physics/common/physics_interpolation")),
		str(ProjectSettings.get_setting("physics/3d/physics_engine"))])

	# The mechanical reason motion read as unsmooth: at these frame times the old
	# `clampf(dt*k,0,1)` smoothing saturated to 1.0, so every eased value jumped
	# straight to its target. Report how saturated each of the project's real
	# rates is at the measured median frame time, old formula vs new.
	print("=== smoothing weight at the measured frame time ===")
	var rates := [3.0, 5.0, 6.0, 7.0, 8.0, 9.0, 10.0, 12.0, 14.0, 20.0]
	if n > 0:
		var dts_med := dts[n / 2]
		print("  dt = %.4f s" % dts_med)
		print("  %-10s %-14s %-14s" % ["rate k", "old clamp", "new ease"])
		var sat_old := 0
		var avg_old := 0.0
		var avg_new := 0.0
		for r in rates:
			var old_w: float = clampf(dts_med * float(r), 0.0, 1.0)
			var new_w: float = Humanoid.ease_w(dts_med, float(r))
			if old_w >= 0.999:
				sat_old += 1
			avg_old += old_w
			avg_new += new_w
			print("  %-10.1f %-14.4f %-14.4f%s" % [float(r), old_w, new_w,
				"  <-- fully saturated" if old_w >= 0.999 else ""])
		print("  saturated rates: old %d of %d, new 0 of %d" % [
			sat_old, rates.size(), rates.size()])
		print("  mean smoothing weight: old %.3f  new %.3f" % [
			avg_old / float(rates.size()), avg_new / float(rates.size())])
	quit()