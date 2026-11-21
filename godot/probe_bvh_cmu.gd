extends SceneTree

const BVHLoaderClass = preload("res://scripts/bvh_loader.gd")
const HumanoidClass = preload("res://scripts/humanoid.gd")
const BVHRetargetClass = preload("res://scripts/bvh_retarget.gd")

const MODEL := "res://assets/people/mike_clean_weights.glb"
const PATH := "res://downloads_test/18_08.bvh"

var _done := false

func _process(_d: float) -> bool:
	if _done:
		return true
	_done = true
	_run()
	return true

func _run() -> void:
	var skel := _load_skeleton(MODEL)
	var res: Dictionary = HumanoidClass.resolve(skel)
	var map: Dictionary = {}
	for slot in res.keys():
		var bi := skel.find_bone(String(res[slot]))
		if bi >= 0:
			map[slot] = bi

	var clip = BVHLoaderClass.load_from_file(PATH)
	var plan = BVHRetargetClass.create_plan(clip, skel, map)

	# REST INVARIANT, against the file's own reference frame.
	#
	# CMU's frame 0 is a synthetic T-pose — every rotation channel exactly 0 —
	# except that its spine joints carry a -16/+21/+11 degree build. Feeding
	# that frame in must reproduce the rig's rest pose to within float noise.
	# `apply_frame` now skips the synthetic frame, so t = -start_time addresses
	# frame 0 explicitly.
	print("  start skip = ", snappedf(plan.start_time, 0.001), " s")
	_reset(skel)
	BVHRetargetClass.apply_frame(plan, -plan.start_time, 1.0)
	skel.force_update_all_bone_transforms()
	var rows: Array = []
	for j in plan.bvh_to_bone.keys():
		var b: int = plan.bvh_to_bone[j]
		var rq := skel.get_bone_rest(b).basis.get_rotation_quaternion().normalized()
		var pq := skel.get_bone_pose_rotation(b).normalized()
		var d := _short_deg(rq.inverse() * pq)
		rows.append([d, skel.get_bone_name(b), clip.joints[j].name])
	rows.sort_custom(func(a, b): return float(a[0]) > float(b[0]))
	for i in mini(8, rows.size()):
		print("  %-14s <- %-16s %6.2f deg" % [rows[i][1], rows[i][2], float(rows[i][0])])

	# Is CMU frame 0 actually a T-pose? Report its channel values for the arms.
	for nm in ["LeftArm", "RightArm", "LeftUpLeg", "RightUpLeg", "Hips"]:
		var ji: int = int(clip.joint_map.get(nm, -1))
		if ji < 0:
			continue
		var lt: Transform3D = clip.sample_joint_local_transform(ji, 0.0)
		print("  frame0 ", nm, " euler-deg ", lt.basis.get_euler() * 180.0 / PI)

	# Frame-to-frame smoothness at the CLIP'S OWN frame rate. Sampling coarser
	# than the clip inflates every number here, which is how a 23-degree real
	# motion got read as a 175-degree snap in the first version of this probe.
	var prev: Dictionary = {}
	var worst := 0.0
	var worst_name := ""
	var dur := BVHRetargetClass.playable_duration(plan)
	var n := mini(clip.frame_count, 400)
	var dt: float = float(clip.frame_time)
	for i in n:
		var t := dt * float(i)
		var poses: Dictionary = BVHRetargetClass.global_poses(plan, t)
		for b in poses.keys():
			var q: Quaternion = (poses[b] as Transform3D).basis.get_rotation_quaternion()
			if prev.has(b):
				var d := _short_deg((prev[b] as Quaternion).inverse() * q)
				if d > worst:
					worst = d
					worst_name = skel.get_bone_name(int(b))
			prev[b] = q
	print("  worst per-frame bone jump: ", snappedf(worst, 0.01), " deg on ", worst_name,
		" over ", snappedf(dt * 1000.0, 0.1), " ms ; playable dur ",
		snappedf(dur, 0.01), " s, start skip ", snappedf(plan.start_time, 0.001))

	# Foot floor: the rig's foot bone sits at 0.106 m in rest, so a planted foot
	# should read near that.
	var lf := int(map.get("LeftFoot", -1))
	var rf := int(map.get("RightFoot", -1))
	var lo := 1e9
	var hi := -1e9
	for i in 30:
		var t := dur * float(i) / 29.0
		var poses: Dictionary = BVHRetargetClass.global_poses(plan, t)
		for b in [lf, rf]:
			if b < 0 or not poses.has(b):
				continue
			var y: float = (poses[b] as Transform3D).origin.y
			lo = minf(lo, y)
			hi = maxf(hi, y)
	print("  foot bone y over clip: ", snappedf(lo, 0.001), " .. ", snappedf(hi, 0.001),
		" (rest 0.106)")
	quit(0)

func _reset(skel: Skeleton3D) -> void:
	skel.clear_bones_global_pose_override()
	for b in range(skel.get_bone_count()):
		skel.reset_bone_pose(b)
	skel.force_update_all_bone_transforms()

func _load_skeleton(path: String) -> Skeleton3D:
	var doc := GLTFDocument.new()
	var state := GLTFState.new()
	var err := doc.append_from_file(path, state)
	if err != OK:
		print("GLTF append failed: ", err)
		return null
	var scene := doc.generate_scene(state)
	root.add_child(scene)
	for n in scene.find_children("*", "Skeleton3D", true, false):
		return n
	return null

func _short_deg(q: Quaternion) -> float:
	var qq := q
	if qq.w < 0.0:
		qq = Quaternion(-qq.x, -qq.y, -qq.z, -qq.w)
	return rad_to_deg(2.0 * acos(clampf(qq.w, -1.0, 1.0)))