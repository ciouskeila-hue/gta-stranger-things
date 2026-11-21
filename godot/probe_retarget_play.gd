extends SceneTree
## Drives a real project character with a downloaded AnimationLibrary and reports
## which bones actually moved, in degrees.
##
## Two things were learned the hard way here and are the reason this probe does
## not use the obvious APIs:
##
## 1. `RetargetModifier3D` (Godot 4.7) takes `profile`, not `bone_map`, and needs
##    the TARGET skeleton's bones to already carry the profile's own names. This
##    project's rigs do not — `mike` is 17 bones named `armL/forearmL/shoulderL`,
##    mapping 5/56. So the retarget goes through the project's own contract
##    instead: Humanoid local-name -> standard slot -> project name.
##
## 2. `AnimationPlayer.advance()` HANGS under `--headless` on these libraries:
##    their tracks address `%GeneralSkeleton:Hips`, a unique-name path that only
##    resolves against the node the library was authored on. The mixer retries the
##    failed resolve forever. Sampling the clip's keyframes directly sidesteps it
##    and is deterministic, which a measurement probe should be anyway.
##
##   & $g --path <proj> --headless -s probe_retarget_play.gd
##   $env:CLIP / $env:LIB_NAME / $env:RIG_ID


func _initialize() -> void:
	var lib_path := OS.get_environment("LIB_NAME")
	if lib_path == "":
		lib_path = "res://tmp_animlib/MeleeLib.res"
	var lib = load(lib_path) as AnimationLibrary
	if lib == null:
		print("FAIL load %s" % lib_path)
		quit()
		return
	var clip_name := OS.get_environment("CLIP")
	if clip_name == "":
		clip_name = "LightWalking"
	if not lib.has_animation(clip_name):
		print("FAIL no clip %s" % clip_name)
		quit()
		return
	var clip: Animation = lib.get_animation(clip_name)

	# ---- source: the library's own bone vocabulary, straight from the tracks.
	var rot_tracks: Array = []      # [bone_name, track_index]
	var names: Array = []
	var has := {}
	for t in clip.get_track_count():
		if clip.track_get_type(t) != Animation.TYPE_ROTATION_3D:
			continue
		var b := String(clip.track_get_path(t).get_concatenated_subnames())
		if b == "":
			continue
		rot_tracks.append([b, t])
		if not has.has(b):
			has[b] = true
			names.append(b)
	print("clip=%s len=%.2f  rot_tracks=%d  bones=%d" % [
		clip_name, clip.length, rot_tracks.size(), names.size()])

	var rig_id := OS.get_environment("RIG_ID")
	if rig_id == "":
		rig_id = "hopper"
	var rig := Rig.new()
	get_root().add_child(rig)
	if not rig.build(rig_id, null):
		print("FAIL rig build")
		quit()
		return
	var tgt: Skeleton3D = rig.skel
	print("target=%s bones=%d coverage=%s" % [rig_id, tgt.get_bone_count(), Humanoid.coverage(tgt)])

	# ---- slot pairing: library bone -> standard slot -> this rig's bone.
	var src_slot: Dictionary = {}
	for b in names:
		src_slot[String(b)] = true
	var tgt_slots: Dictionary = Humanoid.resolve(tgt)
	var pair: Array = []       # [bone_name, track_index, target_bone_index, slot]
	for rt in rot_tracks:
		var b := String(rt[0])
		var slot := _slot_of(b)
		if slot == "" or not tgt_slots.has(slot):
			continue
		var d := tgt.find_bone(String(tgt_slots[slot]))
		if d < 0:
			continue
		pair.append([b, int(rt[1]), d, slot])
	print("paired tracks=%d  rig slots=%d" % [pair.size(), tgt_slots.size()])

	# ---- sample the clip and apply per-frame deltas to the rig's bones.
	var n := 120
	var dur := maxf(clip.length, 0.2)
	var peak: Dictionary = {}
	var prev: Dictionary = {}
	var acc: Dictionary = {}        # target bone index -> cumulative rotation
	for f in n:
		var when: float = dur * float(f) / float(n - 1)
		for p in pair:
			var qs: Quaternion = _sample_rot(clip, int(p[1]), when)
			var key := String(p[0])
			var q0: Quaternion = prev.get(key, qs)
			prev[key] = qs
			var delta: Quaternion = q0.inverse() * qs
			var d := int(p[2])
			# Accumulate on the TARGET and measure there. That is what a viewer
			# sees: the pose the bone actually reaches, not the source's numbers.
			var a: Quaternion = acc.get(d, Quaternion.IDENTITY) * delta
			acc[d] = a
			tgt.set_bone_pose_rotation(d, a)
			peak[key] = maxf(float(peak.get(key, 0.0)), _short_deg(a))
	# Report the excursion from rest at the end, which is the visible pose.
	for p in pair:
		var a: Quaternion = acc.get(int(p[2]), Quaternion.IDENTITY)
		peak[String(p[0])] = maxf(float(peak.get(String(p[0]), 0.0)), _short_deg(a))

	var moved := 0
	var biggest: Array = []
	for k in peak.keys():
		var deg := float(peak[k])
		if deg > 2.0:
			moved += 1
		biggest.append([deg, String(k)])
	biggest.sort_custom(func(a, b): return float(a[0]) > float(b[0]))
	print("samples=%d  paired bones moving >2deg: %d/%d" % [n, moved, pair.size()])
	for k in mini(14, biggest.size()):
		print("   %-18s %6.1f deg" % [biggest[k][1], float(biggest[k][0])])
	quit()


## `Quaternion.get_angle()` returns [0, 2π], not [0, π]: a quaternion and its
## negation are the same rotation, but the angle is not. Read raw, a leg swing
## came back as 359.9° — which is 0.1° of motion with the sign flipped. Fold to
## the short way round.
func _short_deg(q: Quaternion) -> float:
	var qq := q
	if qq.w < 0.0:
		qq = Quaternion(-qq.x, -qq.y, -qq.z, -qq.w)
	return rad_to_deg(2.0 * acos(clampf(qq.w, -1.0, 1.0)))


## The standard slot a library bone name belongs to, by asking the same alias
## table with a one-bone skeleton.
func _slot_of(bone: String) -> String:
	var sk := Skeleton3D.new()
	sk.add_bone(bone)
	var res := Humanoid.resolve(sk)
	sk.free()
	for slot in res.keys():
		return String(slot)
	return ""


## Linear/slerp sample of one rotation track at `when`, in the clip's own time.
func _sample_rot(clip: Animation, track: int, when: float) -> Quaternion:
	var keys := clip.track_get_key_count(track)
	if keys == 0:
		return Quaternion.IDENTITY
	if keys == 1:
		return clip.track_get_key_value(track, 0)
	var prev_t := clip.track_get_key_time(track, 0)
	var prev_v: Quaternion = clip.track_get_key_value(track, 0)
	for k in range(1, keys):
		var kt := clip.track_get_key_time(track, k)
		var kv: Quaternion = clip.track_get_key_value(track, k)
		if kt >= when:
			var span := kt - prev_t
			if span <= 0.00001:
				return kv
			return prev_v.slerp(kv, clampf((when - prev_t) / span, 0.0, 1.0))
		prev_t = kt
		prev_v = kv
	return prev_v