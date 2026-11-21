extends SceneTree
## Proves the requirement the user stated in words: "the mouth must move while
## the character talks, without audio, even though I add the voice later".
##
## Plays a downloaded clip AND marks the rig as speaking, then measures the jaw
## bone's global pose excursion frame by frame. A number here, not an impression:
## if the mocap write is clobbering the mouth, the jaw travel comes back at 0.
##
##   & $g --path <proj> --headless -s probe_mouth.gd

func _initialize() -> void:
	var rig := Rig.new()
	get_root().add_child(rig)
	if not rig.build("hopper", null):
		print("FAIL build")
		quit()
		return
	var skel: Skeleton3D = rig.skel
	var jaw := skel.find_bone("jaw_end")  # the TIP: the hinge itself never moves when the jaw rotates
	print("measuring bone=%d name=%s" % [jaw, skel.get_bone_name(jaw)])

	# Baseline the jaw with the mouth shut and a clip playing.
	rig.play_action("jog")
	rig._mc_want_blend = 1.0
	rig._mc_blend = 1.0
	for i in 40:
		rig.animate(1.0 / 60.0, 0.0, false, "")
	var shut: Vector3 = skel.get_bone_global_pose(jaw).origin

	var lo := 0.0
	var hi := 0.0
	for i in 90:
		rig.animate(1.0 / 60.0, 0.0, true, "")
		var y: float = skel.get_bone_global_pose(jaw).origin.y - shut.y
		lo = minf(lo, y)
		hi = maxf(hi, y)
	print("speaking over a clip: jaw travel %.2f mm (down) .. %.2f mm (up)" % [
		-lo * 1000.0, hi * 1000.0])
	print("jaw open value=%.2f  blend=%.2f  mocap=%s" % [
		rig._jaw, rig._mc_blend, rig.mocap_action])
	print("MOUTH MOVES" if (-lo) > 0.004 else "MOUTH FROZEN")

	# And with no clip at all, the original path must still work. Measured on a
	# FRESH rig: `stop_mocap` clears the bind table, which also removes `jaw_end`
	# from the carried set, and the tip then stops being written at all — that is
	# the probe's own state, not the game's, and reusing this rig would have
	# reported a false failure.
	print("--- procedural path, no clip ever played ---")
	var rig2 := Rig.new()
	get_root().add_child(rig2)
	if not rig2.build("hopper", null):
		print("FAIL build 2")
		quit()
		return
	var skel2: Skeleton3D = rig2.skel
	var tip := skel2.find_bone("jaw_end")
	for i in 20:
		rig2.animate(1.0 / 60.0, 0.0, false, "")
	var shut2: Vector3 = skel2.get_bone_global_pose(tip).origin
	var d2 := 0.0
	for i in 90:
		rig2.animate(1.0 / 60.0, 0.0, true, "")
		d2 = maxf(d2, absf(skel2.get_bone_global_pose(tip).origin.y - shut2.y))
	print("procedural-only jaw travel %.2f mm -> %s" % [
		d2 * 1000.0, "OK" if d2 > 0.004 else "FROZEN"])
	quit()