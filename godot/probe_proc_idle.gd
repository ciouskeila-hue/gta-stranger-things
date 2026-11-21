extends SceneTree
## Measures the PROCEDURAL idle — the pose the user actually complained about.
##
## The captured takes were audited and came back clean (hipFrac 0.00-0.10), but
## captures only run during a story scene. Every other second of play the body is
## driven by rig.gd's synth, so that is where "he never takes his hands out of
## his pockets" lives. This probe measures the synth with the same two numbers
## the capture audit uses, so the two can be compared directly:
##
##   hipFrac     fraction of sampled frames with a hand within 13 cm of its own
##               hip bone. 1.00 means "in the pockets, permanently".
##   travel      total wrist path over the take, in metres. A statue reads ~0.
##   still       longest run of consecutive frames where NEITHER wrist moved
##               more than 2 mm. This is the number that catches "the body
##               breathes but the arms are props".
##
## Runs standing still (speed 0), which is almost all of a conversation, and
## again at a walk, where the synth's anti-phase swing should dominate.

const RigClass = preload("res://scripts/rig.gd")

const SECONDS := 20.0
const DT := 1.0 / 60.0
const HIP_R := 0.13

var _done := false

func _process(_d: float) -> bool:
	if _done:
		return true
	_done = true
	_run()
	return true

func _run() -> void:
	var rig = RigClass.new()
	var built: bool = rig.build("mike")
	root.add_child(rig)
	print("built mike: ", built, "  bones ", rig.skel.get_bone_count())
	for speed in [0.0, 0.55, 1.4]:
		_measure(rig, speed, speed == 0.0)
	quit(0)

func _measure(rig, speed: float, speaking: bool) -> void:
	# Reset every stateful thing that would otherwise carry over between runs.
	rig._t = 0.0
	rig._phase = 0.0
	rig._speed = speed
	rig._talk_prev = {}
	rig._breath_phase = 0.0
	rig._weight_shift_phase = 0.0
	var sk: Skeleton3D = rig.skel
	var lh := sk.find_bone(rig.model_bone("hand_l"))
	var rh := sk.find_bone(rig.model_bone("hand_r"))
	var lhip := sk.find_bone(rig.model_bone("upperleg_l"))
	var rhip := sk.find_bone(rig.model_bone("upperleg_r"))
	if lh < 0 or rh < 0 or lhip < 0 or rhip < 0:
		print("bone lookup failed: lh ", lh, " rh ", rh, " lhip ", lhip, " rhip ", rhip)
		return

	var n := int(SECONDS / DT)
	var prev_l := Vector3.ZERO
	var prev_r := Vector3.ZERO
	var travel_l := 0.0
	var travel_r := 0.0
	var hip_n := 0
	var hip_hits := 0
	# `still` counts the longest run of frames where neither wrist travelled
	# more than 2 mm, expressed in seconds.
	var still_run := 0
	var still_best := 0
	var lo_y := 1e9
	var hi_y := -1e9
	for i in n:
		rig.animate(DT, speed, speaking, "idle")
		sk.force_update_all_bone_transforms()
		var pl: Vector3 = sk.get_bone_global_pose(lh).origin
		var pr: Vector3 = sk.get_bone_global_pose(rh).origin
		if i > 0:
			var dl := pl.distance_to(prev_l)
			var dr := pr.distance_to(prev_r)
			travel_l += dl
			travel_r += dr
			if maxf(dl, dr) > 0.002:
				still_run = 0
			else:
				still_run += 1
				still_best = maxi(still_best, still_run)
		if i % 3 == 0:
			var hl: Vector3 = sk.get_bone_global_pose(lhip).origin
			var hr: Vector3 = sk.get_bone_global_pose(rhip).origin
			hip_n += 2
			if pl.distance_to(hl) < HIP_R:
				hip_hits += 1
			if pr.distance_to(hr) < HIP_R:
				hip_hits += 1
		lo_y = minf(lo_y, minf(pl.y, pr.y))
		hi_y = maxf(hi_y, maxf(pl.y, pr.y))
		prev_l = pl
		prev_r = pr
	var secs := float(n) * DT
	print("\n--- procedural, speed %.2f m/s, %s ---" % [speed, "standing" if speed == 0.0 else "moving"])
	print("  hipFrac  %5.3f   (1.00 = hands permanently at the hips)" % (float(hip_hits) / float(maxi(hip_n, 1))))
	print("  travel   L %5.2f m  R %5.2f m  over %.0f s  (%.3f / %.3f m per s)" % [
		travel_l, travel_r, secs, travel_l / secs, travel_r / secs])
	print("  still    longest frozen wrist run %.2f s" % (float(still_best) * DT))
	print("  wrist y  %.3f .. %.3f m" % [lo_y, hi_y])