extends SceneTree
## "Camera must be AAA" is a claim that has to be measured, not asserted. The
## things that separate a professional camera from a hobby one are:
##
##   1. no accidental jitter — the per-frame step of the lens should be smooth,
##      and the second difference (acceleration) should not spike frame to frame
##   2. cuts happen where they are meant to and only there — a camera that
##      teleports mid-shot reads as a bug
##   3. within a shot the lens moves CONTINUOUSLY, never in discrete jumps
##
## This drives a real conversation scene through the real director and records the
## lens position every frame, then reports the step and acceleration distributions.
## A cut shows up as one huge step; jitter shows up as high acceleration relative
## to the step.

const SECONDS := 30.0


func _initialize() -> void:
	var ps: PackedScene = load("res://scenes/main.tscn")
	var main := ps.instantiate()
	get_root().add_child(main)
	for i in 6:
		await process_frame

	var cam: Camera3D = main.camera
	var d: Director = main.director

	# Drive the REAL director entry point (director.run_scene) rather than trying
	# to teleport the player onto a marker. Walking there would take minutes; this
	# exercises the same shot machinery with a real mission dictionary.
	var started := false
	var mission: Dictionary = {}
	var all: Array = main.story.missions
	for m in all:
		if m is Dictionary and not (m as Dictionary).get("scene", []).is_empty():
			mission = m
			break
	if not mission.is_empty() and main.player and main.player.rig:
		main.director.run_scene(mission, main.player.rig)
		started = true
	print("scene started = %s  director.active = %s  lines = %d" % [
		str(started), str(d.active), d._line_count])

	var pos: Array[Vector3] = []
	var t0 := Time.get_ticks_msec()
	while (Time.get_ticks_msec() - t0) / 1000.0 < SECONDS:
		await process_frame
		if cam:
			pos.append(cam.global_position)

	print("=== camera continuity over %.0f s, %d samples ===" % [SECONDS, pos.size()])
	if pos.size() < 4:
		print("  not enough samples")
		quit()
		return

	var steps: Array[float] = []
	var accels: Array[float] = []
	var cut_frames := 0
	for i in range(1, pos.size()):
		steps.append(pos[i].distance_to(pos[i - 1]))
	for i in range(1, steps.size()):
		accels.append(absf(steps[i] - steps[i - 1]))

	steps.sort()
	accels.sort()
	var n := steps.size()
	var an := accels.size()

	print("  per-frame lens travel:")
	print("    p50=%.4f m  p95=%.4f m  max=%.4f m" % [
		steps[n / 2], steps[int(n * 0.95)], steps[n - 1]])
	# Frame-to-frame change in travel. High relative to the step means stutter.
	var p50 := maxf(steps[n / 2], 1e-6)
	print("  frame-to-frame change (accel proxy):")
	print("    p50=%.5f m  p95=%.5f m  max=%.5f m" % [
		accels[an / 2], accels[int(an * 0.95)], accels[an - 1]])
	print("    max/p50 = %.2f  %s" % [accels[an - 1] / maxf(accels[an / 2], 1e-6),
		"SMOOTH" if accels[an - 1] / maxf(accels[an / 2], 1e-6) < 60.0 else "SPIKY"])
	print("  cuts (single step over 0.5 m, a real camera teleport):")
	for s in steps:
		if s > 0.5:
			cut_frames += 1
	var big_steps := 0
	for s in steps:
		if s > 0.5:
			big_steps += 1
	print("    %d of %d frames (%.1f%%) exceed 0.5 m in one frame" % [
		big_steps, n, 100.0 * float(big_steps) / float(n)])
	print("  fov=%.1f  pos=%s" % [cam.fov if cam else 0.0, str(pos[pos.size() - 1])])
	quit()