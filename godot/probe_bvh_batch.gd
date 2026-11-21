extends SceneTree
## Adversarial batch audit of every BVH clip staged for cutscene use.
##
## Each clip is judged on numbers, not on "looks fine":
##
##   1. REST INVARIANT  feed the file's own reference frame back through the
##      retarget and the rig must return to its rest rotation. Anything over
##      0.5 deg here means the clip is being played with a permanent offset.
##   2. START SKIP      seconds of synthetic lead frame removed.
##   3. PER-FRAME JUMP  worst single-bone rotation change between consecutive
##      frames, sampled at the clip's own frame time. A pop reads as >20 deg.
##   4. HAND TRAVEL     total path length of both hands over the clip. A static
##      pose (the hands-in-pockets complaint) reads as <0.15 m for the whole
##      take; a person gesturing reads in the metres.
##   5. HAND-AT-HIP     fraction of sampled frames where a hand is within
##      0.13 m of its own hip bone. "Hands in pockets" is precisely that
##      configuration being the steady state, so this is the number to minimise.
##   6. FOOT FLOOR      lowest foot-bone height across the take, against the
##      rig's rest foot height, so floor clipping is visible as a negative.
##
## Runs in _process(): poses written before the Skeleton3D is inside the tree
## do not propagate to children, which makes a perfectly good clip measure as
## zero motion. See probe_bvh_audit.gd for the case matrix that proved it.

const BVHLoaderClass = preload("res://scripts/bvh_loader.gd")
const HumanoidClass = preload("res://scripts/humanoid.gd")
const BVHRetargetClass = preload("res://scripts/bvh_retarget.gd")

const MODEL := "res://assets/people/mike_clean_weights.glb"
const DIR := "res://downloads_test/bvh_batch/"

var _done := false

func _process(_d: float) -> bool:
	if _done:
		return true
	_done = true
	_run()
	return true

func _run() -> void:
	var skel := _load_skeleton(MODEL)
	if skel == null:
		quit(1)
		return
	var res: Dictionary = HumanoidClass.resolve(skel)
	var map: Dictionary = {}
	for slot in res.keys():
		var bi := skel.find_bone(String(res[slot]))
		if bi >= 0:
			map[slot] = bi
	print("bones mapped from humanoid profile: ", map.size(), " / 56")

	var rest_foot_y := skel.get_bone_global_rest(int(map.get("LeftFoot", 0))).origin.y
	print("rig rest foot y = ", snappedf(rest_foot_y, 0.001), " m ; rig height-ish bones=", skel.get_bone_count())

	var files := _list_dir(DIR)
	if files.is_empty():
		print("no clips found under ", DIR)
		quit(1)
		return

	print("\n%-10s %7s %6s %6s %6s %5s %7s %7s %7s %5s %4s" % [
		"clip", "dur_s", "skip", "rest", "peak", "jerk", "travelL", "travelR", "hipFrac", "nJnt", "fix"])
	var pass_n := 0
	for f in files:
		var clip = BVHLoaderClass.load_from_file(DIR + f)
		if clip == null or clip.joints.is_empty():
			print("%-10s  LOAD FAILED" % f)
			continue
		var plan = BVHRetargetClass.create_plan(clip, skel, map)
		var row := _audit(clip, plan, skel, map, rest_foot_y)
		print("%-10s %7.2f %6.3f %6.2f %6.2f %5d %7.3f %7.3f %7.3f %5d %4d%s" % [
			f.get_basename(), float(row["dur"]), float(row["skip"]), float(row["rest"]),
			float(row["jump"]), int(row["jerk_hits"]), float(row["tl"]), float(row["tr"]),
			float(row["hip"]), int(row["nj"]), int(clip.spikes_repaired),
			"   <-- FAIL" if bool(row["fail"]) else ""])
		if bool(row["fail"]):
			print("           jerk %d (worst %.2f deg on %s) ; foot %.3f m vs rest" % [
				int(row["jerk_hits"]), float(row["jerk"]), String(row["jerk_bone"]),
				float(row["foot"])])
		if not bool(row["fail"]):
			pass_n += 1
	print("\n", pass_n, " / ", files.size(), " clips passed all gates")
	quit(0)

## Gates: rest <= 0.5 deg, mapped joints >= 15, no isolated jerk, travel >= 0.15 m.
##
## THE JUMP GATE IS A JERK GATE, NOT A MAGNITUDE GATE, and that is the whole
## point of this probe. Measured on these clips at 120 fps:
##
##   138_14 LeftArm   steps 4.0 6.1 8.0 10.7 14.4 18.2 19.4 23.4 10.1 4.0 2.6
##                    peak 23.4 -- a smooth accelerate-and-stop: REAL motion.
##                    A magnitude gate flags this. A jerk gate does not.
##
##   19_08 LeftHand   steps 1.3 1.3 1.4 1.1 1.1 1.8 2.1 [19.6] 0.2 0.2 0.3
##                    peak 19.6 -- a flat line interrupted once: a DEFECT.
##                    A magnitude gate passes this. A jerk gate does not.
##
## Physically: 23 degrees per 8.3 ms is 2770 deg/s, inside what a human arm
## reaches in a flick; a 19.6-degree step out of a 2-degree background is not
## a speed a limb can hold for one frame and abandon the next. So the gate asks
## the same question the repair asks -- is this step an outlier against its own
## neighbourhood -- and a clip passes when the repair has left no such outlier.
func _audit(_clip, plan, skel: Skeleton3D, map: Dictionary, rest_foot_y: float) -> Dictionary:
	# `jump` starts at 0 and is a running MAX. Starting it at a large sentinel
	# would make every comparison fail and report the sentinel forever — which is
	# exactly what the first run did (999.00 on every clip).
	var out := {"dur": BVHRetargetClass.playable_duration(plan),
		"skip": plan.start_time, "nj": plan.bvh_to_bone.size(),
		"rest": 999.0, "jump": 0.0, "tl": 0.0, "tr": 0.0, "hip": 1.0,
		"foot": 0.0, "jump_n": 0, "jump_bone": "", "jump_t": 0.0, "fail": true}

	# 3. PER-FRAME JUMP is measured on each bone's OWN rotation, not its global
	# orientation. This was wrong in the first version and produced false
	# failures: when the upper arm swings, the forearm's world orientation
	# changes by the same amount although the elbow has not moved at all.
	# Measured on `80_48.bvh` frame 713: LeftArm local 36.9 deg / global 36.7,
	# LeftForeArm local 5.5 deg / global 36.9. The forearm was reported as
	# popping 36.9 degrees when its own pose changed by 5.5. So the local delta
	# is computed by removing the parent's rotation, which is what actually
	# drives skin deformation and what a viewer perceives as a pop.
	# 1. rest invariant
	_reset(skel)
	BVHRetargetClass.apply_frame(plan, -plan.start_time, 1.0)
	skel.force_update_all_bone_transforms()
	var worst := 0.0
	for j in plan.bvh_to_bone.keys():
		var b: int = plan.bvh_to_bone[j]
		var rq := skel.get_bone_rest(b).basis.get_rotation_quaternion().normalized()
		var pq := skel.get_bone_pose_rotation(b).normalized()
		worst = maxf(worst, _short_deg(rq.inverse() * pq))
	out["rest"] = worst
	_reset(skel)

	# 2-6. walk the clip at its own frame rate
	#
	# The first version of this probe sampled a fixed 240 steps regardless of
	# clip length. On a 15 s CMU take that is a 62 ms stride over a 120 fps
	# file, so each "per-frame jump" was really a seven-frame jump and every
	# gesture clip reported 40-95 degrees of phantom popping. Sample EVERY
	# frame — a pop is a discontinuity between two adjacent frames or it is
	# not a pop.
	var dt: float = float(plan.bvh_clip.frame_time)
	var dur: float = maxf(float(out["dur"]), 0.001)
	var steps := maxi(2, int(round(dur / maxf(dt, 0.0001))) + 1)
	var prev_local: Dictionary = {}
	var step_hist: Dictionary = {}
	var tl := 0.0
	var tr := 0.0
	var hip_n := 0
	var hip_hits := 0
	var lo_foot := 1e9
	var lh := int(map.get("LeftHand", -1))
	var rh := int(map.get("RightHand", -1))
	var lhip := int(map.get("LeftUpperLeg", -1))
	var rhip := int(map.get("RightUpperLeg", -1))
	var lfoot := int(map.get("LeftFoot", -1))
	var rfoot := int(map.get("RightFoot", -1))
	var prev_lh := Vector3.ZERO
	var prev_rh := Vector3.ZERO
	for i in steps:
		var t := dur * float(i) / float(steps - 1)
		var poses: Dictionary = BVHRetargetClass.global_poses(plan, t)
		# Per-frame LOCAL rotation delta, collected per bone so the jerk test can
		# look at each bone's own step history. Global deltas are deliberately
		# NOT used: a rigid child inherits its parent's swing, which measured a
		# forearm at 36.9 degrees when its own pose changed 5.5.
		for b in poses.keys():
			var q: Quaternion = (poses[b] as Transform3D).basis.get_rotation_quaternion()
			var p_bone := skel.get_bone_parent(int(b))
			var pq := Quaternion.IDENTITY
			if p_bone >= 0 and poses.has(p_bone):
				pq = (poses[p_bone] as Transform3D).basis.get_rotation_quaternion()
			var local_q: Quaternion = (pq.inverse() * q).normalized()
			if prev_local.has(b):
				var d := _short_deg((prev_local[b] as Quaternion).inverse() * local_q)
				if not step_hist.has(b):
					step_hist[b] = PackedFloat32Array()
				(step_hist[b] as PackedFloat32Array).append(d)
				if d > float(out["jump"]):
					out["jump"] = d
					out["jump_bone"] = skel.get_bone_name(int(b))
					out["jump_t"] = t
				out["jump_n"] = int(out["jump_n"]) + 1
			prev_local[b] = local_q
		# hand travel + hip proximity
		if poses.has(lh) and poses.has(rh):
			var pl: Vector3 = (poses[lh] as Transform3D).origin
			var pr: Vector3 = (poses[rh] as Transform3D).origin
			if i > 0:
				tl += pl.distance_to(prev_lh)
				tr += pr.distance_to(prev_rh)
			prev_lh = pl
			prev_rh = pr
			for pair in [[pl, lhip], [pr, rhip]]:
				var hand: Vector3 = pair[0]
				var hipb: int = int(pair[1])
				if hipb >= 0 and poses.has(hipb):
					hip_n += 1
					if hand.distance_to((poses[hipb] as Transform3D).origin) < 0.13:
						hip_hits += 1
		for fb in [lfoot, rfoot]:
			if fb >= 0 and poses.has(fb):
				lo_foot = minf(lo_foot, (poses[fb] as Transform3D).origin.y)
	# Isolated-jerk count: same test the repair uses. Because `create_plan`
	# already ran the repair, anything this finds is a spot the repair could not
	# fix (a corruption span long enough that the median itself is corrupted) or
	# a pop introduced by the retarget. Either way it is a real defect.
	var jerk_worst := 0.0
	var jerk_bone := ""
	var jerk_hits := 0
	for b in step_hist.keys():
		var h: PackedFloat32Array = step_hist[b]
		var m := h.size()
		if m < 9:
			continue
		for i in range(1, m - 1):
			if h[i] < 8.0:
				continue
			var local: Array[float] = []
			for k in range(maxi(0, i - 5), mini(m, i + 6)):
				if k != i:
					local.append(h[k])
			local.sort()
			var med: float = local[local.size() / 2]
			if h[i] > maxf(med * 3.0, 8.0):
				jerk_hits += 1
				if h[i] > jerk_worst:
					jerk_worst = h[i]
					jerk_bone = skel.get_bone_name(int(b))
	out["jerk_hits"] = jerk_hits
	out["jerk"] = jerk_worst
	out["jerk_bone"] = jerk_bone

	out["tl"] = tl
	out["tr"] = tr
	out["hip"] = float(hip_hits) / float(maxi(hip_n, 1))
	out["foot"] = lo_foot - rest_foot_y
	# A clip whose sampled poses produced no consecutive pairs cannot claim to
	# be smooth; treat a missing measurement as a failure, not a pass.
	out["fail"] = float(out["rest"]) > 0.5 or int(out["nj"]) < 15 \
		or int(out["jump_n"]) == 0 or int(out["jerk_hits"]) > 0 \
		or (tl + tr) < 0.15
	return out

func _reset(skel: Skeleton3D) -> void:
	skel.clear_bones_global_pose_override()
	for b in range(skel.get_bone_count()):
		skel.reset_bone_pose(b)
	skel.force_update_all_bone_transforms()

func _load_skeleton(path: String) -> Skeleton3D:
	var doc := GLTFDocument.new()
	var state := GLTFState.new()
	if doc.append_from_file(path, state) != OK:
		print("GLTF append failed for ", path)
		return null
	var scene := doc.generate_scene(state)
	root.add_child(scene)
	for n in scene.find_children("*", "Skeleton3D", true, false):
		return n
	return null

## Directory listing without relying on an imported resource cache.
func _list_dir(rel: String) -> PackedStringArray:
	var out := PackedStringArray()
	var abs := ProjectSettings.globalize_path(rel)
	var d := DirAccess.open(abs)
	if d == null:
		return out
	d.list_dir_begin()
	var n := d.get_next()
	while n != "":
		if not d.current_is_dir() and n.to_lower().ends_with(".bvh"):
			out.append(n)
		n = d.get_next()
	d.list_dir_end()
	out.sort()
	return out

func _short_deg(q: Quaternion) -> float:
	var qq := q
	if qq.w < 0.0:
		qq = Quaternion(-qq.x, -qq.y, -qq.z, -qq.w)
	return rad_to_deg(2.0 * acos(clampf(qq.w, -1.0, 1.0)))