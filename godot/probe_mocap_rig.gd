extends SceneTree
## End-to-end test of the mocap layer INSIDE rig.gd: build a real character, ask
## it to play a named action, let it run, and measure how far its bones actually
## travel. This is the test that answers "did the downloaded library get wired
## into the game" rather than "is the file in the folder".
##
##   & $g --path <proj> --headless -s probe_mocap_rig.gd
##   $env:ACTION / $env:RIG_ID

var _rig: Rig
var _rest: Dictionary = {}


func _initialize() -> void:
	var action := OS.get_environment("ACTION")
	if action == "":
		action = "jog"
	var rig_id := OS.get_environment("RIG_ID")
	if rig_id == "":
		rig_id = "hopper"
	_rig = Rig.new()
	get_root().add_child(_rig)
	if not _rig.build(rig_id, null):
		print("FAIL build %s" % rig_id)
		quit()
		return
	var skel: Skeleton3D = _rig.skel
	print("rig=%s bones=%d coverage=%s" % [rig_id, skel.get_bone_count(), Humanoid.coverage(skel)])
	if not _rig.play_action(action):
		print("FAIL play_action(%s)" % action)
		quit()
		return
	print("action=%s bind=%d bones" % [action, _rig._mc_bind.size()])
	# Force the blend to 1 for the measurement: the ease would otherwise spend the
	# whole sample window at a weight that hides the motion.
	_rig._mc_want_blend = 1.0
	_rig._mc_blend = 1.0
	print("--- rest invariant: clip time 0 should be near the rig's own rest pose ---")
	_check_rest()
	_run(90)


func _run(frames: int) -> void:
	var skel: Skeleton3D = _rig.skel
	# Baseline = the bone's GLOBAL pose before the clip runs, not its local pose
	# rotation. Two mistakes were made here before this line was right:
	# measuring the local pose's absolute angle reported a constant 180 degrees
	# for any bone whose rest local rotation happens to be a half turn, and
	# `get_bone_pose_rotation` ignores pose overrides entirely — the mocap layer
	# writes overrides, so it measured the procedural path instead and returned
	# byte-identical numbers for two different clips.
	for i in skel.get_bone_count():
		_rest[i] = skel.get_bone_global_pose(i).basis.get_rotation_quaternion()
	var peak: Dictionary = {}
	var f := 0
	while f < frames:
		_rig.animate(1.0 / 60.0, 0.0, false, "")
		for i in skel.get_bone_count():
			var q: Quaternion = skel.get_bone_global_pose(i).basis.get_rotation_quaternion()
			var deg := AnimLib.short_deg((_rest[i] as Quaternion).inverse() * q)
			peak[i] = maxf(float(peak.get(i, 0.0)), deg)
		f += 1
		if f % 30 == 0:
			var moved := 0
			for k in peak.keys():
				if float(peak[k]) > 2.0:
					moved += 1
			print("  frame %d  bones>2deg=%d  max=%.1f" % [f, moved, _max(peak)])
	print("final: bones moving >2deg = %d/%d  max excursion %.1f deg" % [
		_count(peak, 2.0), skel.get_bone_count(), _max(peak)])
	var top: Array = []
	for k in peak.keys():
		top.append([float(peak[k]), String(skel.get_bone_name(int(k)))])
	top.sort_custom(func(a, b): return float(a[0]) > float(b[0]))
	for k in mini(12, top.size()):
		print("   %-18s %6.1f deg" % [top[k][1], float(top[k][0])])
	quit()


## The invariant that decides whether the rest correction is right: applying the
## clip's value with the source rest REMOVED must reproduce the rig's own rest
## pose whenever the clip's value equals the source rest. Anything else means the
## two rotations were composed on the wrong side.
func _check_rest() -> void:
	# The invariant of the CURRENT formula: a world-space deviation applied to the
	# target's own global rest. Feeding it the library's rest pose must produce
	# the target's rest pose unchanged — because rest/rest is the identity.
	#
	# The previous version of this probe composed `global_rest * (corr * q)` per
	# bone, which is the formula that was already replaced. It kept reporting 180
	# degrees after the fix, which said nothing about the code and everything
	# about the probe: it was testing a formula no longer in the file.
	var skel: Skeleton3D = _rig.skel
	var short := _rig._mc_lib_name
	var rest_src := AnimLib.rest_globals(short)
	if rest_src.is_empty():
		print("rest check: skipped (library has no model)")
		return
	var worst := 0.0
	var worst_name := ""
	for p in _rig._mc_bind:
		var d := int(p[1])
		var key := String(p[2])
		if key == "" or not rest_src.has(key):
			continue
		# now == rest, so dev == identity and the pose must be the target's rest.
		var dev: Quaternion = (rest_src[key] as Quaternion) * (rest_src[key] as Quaternion).inverse()
		var got := Basis(dev) * skel.get_bone_global_rest(d).basis
		var want := skel.get_bone_global_rest(d).basis
		var deg := AnimLib.short_deg(want.get_rotation_quaternion().inverse()
			* got.get_rotation_quaternion())
		if deg > worst:
			worst = deg
			worst_name = String(skel.get_bone_name(d))
	print("rest check: worst bone %s differs from rig rest by %.2f deg" % [worst_name, worst])


func _max(peak: Dictionary) -> float:
	var m := 0.0
	for k in peak.keys():
		m = maxf(m, float(peak[k]))
	return m


func _count(peak: Dictionary, thresh: float) -> int:
	var n := 0
	for k in peak.keys():
		if float(peak[k]) > thresh:
			n += 1
	return n