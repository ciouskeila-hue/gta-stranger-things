extends SceneTree

const BVHLoaderClass = preload("res://scripts/bvh_loader.gd")
const HumanoidClass = preload("res://scripts/humanoid.gd")
const BVHRetargetClass = preload("res://scripts/bvh_retarget.gd")

const MODEL := "res://assets/people/mike_clean_weights.glb"

var _done := false

## Runs in `_process`, not `_initialize`.
##
## MEASURED, and the reason this probe is shaped this way: under `_initialize`
## the SceneTree's root is not yet inside the tree, and bone poses written then
## do NOT reach the children's global poses. `set_bone_pose_rotation(7, ...)`
## followed by `force_update_all_bone_transforms()` left `hand_l` exactly at its
## rest origin — the retarget looked inert when it was only unrooted. Every
## measurement below needs a live tree.
func _process(_d: float) -> bool:
	if _done:
		return true
	_done = true
	_run()
	return true

func _run() -> void:
	print("--- BEGINNING BVH INVARIANT & ACCURACY AUDIT ---")
	var clip = BVHLoaderClass.load_from_file("res://assets/anim/bvh/test_baseline.bvh")
	if clip == null:
		print("AUDIT FAILED: Could not load test_baseline.bvh")
		quit(1)
		return

	print("1. BVH Parsing Verified:")
	print("   Joints parsed: ", clip.joints.size())
	print("   Frames: ", clip.frame_count, " Time: ", clip.frame_time)
	print("   Total channels: ", clip.total_channels, " Motion rows: ", clip.motion_data.size())

	var skel := _load_skeleton(MODEL)
	if skel == null:
		print("AUDIT FAILED: Skeleton3D not found on Mike model")
		quit(1)
		return
	print("   skeleton in tree: ", skel.is_inside_tree())

	print("2. Target Skeleton Found with ", skel.get_bone_count(), " bones")

	var res: Dictionary = HumanoidClass.resolve(skel)
	var map: Dictionary = {}
	for slot in res.keys():
		var bi := skel.find_bone(String(res[slot]))
		if bi >= 0:
			map[slot] = bi
	print("3. Humanoid Mapped Slots: ", map.size(), " / 56")

	var plan = BVHRetargetClass.create_plan(clip, skel, map)
	print("4. BVH Joints Mapped to Skeleton: ", plan.bvh_to_bone.size())

	# ---- Invariant: source rest in -> target rest out.
	_reset_pose(skel)
	BVHRetargetClass.apply_frame(plan, 0.0, 1.0)
	skel.force_update_all_bone_transforms()
	var max_err_deg: float = 0.0
	var worst := ""
	for j_idx in plan.bvh_to_bone.keys():
		var b_idx: int = plan.bvh_to_bone[j_idx]
		var rest_q := skel.get_bone_rest(b_idx).basis.get_rotation_quaternion().normalized()
		var pose_q := skel.get_bone_pose_rotation(b_idx).normalized()
		var angle := _short_deg(rest_q.inverse() * pose_q)
		if angle > max_err_deg:
			max_err_deg = angle
			worst = "%s (%s)" % [skel.get_bone_name(b_idx), clip.joints[j_idx].name]
	print("5. Rest Invariant Maximum Deviation: ", snappedf(max_err_deg, 0.001),
		" degrees   worst=", worst)

	# ---- Motion must move things.
	_reset_pose(skel)
	BVHRetargetClass.apply_frame(plan, clip.frame_time, 1.0)
	skel.force_update_all_bone_transforms()
	var moved := 0
	var max_move := 0.0
	for j_idx in plan.bvh_to_bone.keys():
		var b_idx: int = plan.bvh_to_bone[j_idx]
		var rest_q := skel.get_bone_rest(b_idx).basis.get_rotation_quaternion().normalized()
		var pose_q := skel.get_bone_pose_rotation(b_idx).normalized()
		var a := _short_deg(rest_q.inverse() * pose_q)
		if a > 4.0:
			moved += 1
		max_move = maxf(max_move, a)
	print("6. Frame 1 drives ", moved, " bones > 4 deg, max ", snappedf(max_move, 0.01), " deg")

	# ---- Hand travel in WORLD space, the number a viewer judges by.
	var travel := 0.0
	for hn in ["LeftHand", "RightHand"]:
		var b := int(map.get(hn, -1))
		if b < 0:
			continue
		_reset_pose(skel)
		BVHRetargetClass.apply_frame(plan, 0.0, 1.0)
		skel.force_update_all_bone_transforms()
		var p0 := skel.get_bone_global_pose(b).origin
		_reset_pose(skel)
		BVHRetargetClass.apply_frame(plan, clip.frame_time, 1.0)
		skel.force_update_all_bone_transforms()
		var p1 := skel.get_bone_global_pose(b).origin
		var d := p0.distance_to(p1)
		print("   ", hn, " frame0=", p0, " frame1=", p1, " travel=", snappedf(d, 0.0001), " m")
		travel = maxf(travel, d)

	print("7. Max hand world travel: ", snappedf(travel, 0.0001), " m")

	var ok := true
	if max_err_deg > 0.5:
		print("AUDIT FAILED: rest deviation ", snappedf(max_err_deg, 0.001), " deg exceeds 0.5 deg")
		ok = false
	if plan.bvh_to_bone.size() < 15:
		print("AUDIT FAILED: only ", plan.bvh_to_bone.size(), " joints mapped")
		ok = false
	if travel <= 0.005:
		print("AUDIT FAILED: hands do not move; the retarget is inert")
		ok = false

	if ok:
		print(">>> ALL BVH AUDIT CHECKS PASSED SUCCESSFULLY! <<<")
	quit(0 if ok else 1)

func _reset_pose(skel: Skeleton3D) -> void:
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
	if scene == null:
		return null
	root.add_child(scene)
	var found: Skeleton3D = null
	for n in scene.find_children("*", "Skeleton3D", true, false):
		found = n
		break
	return found

func _short_deg(q: Quaternion) -> float:
	var qq := q
	if qq.w < 0.0:
		qq = Quaternion(-qq.x, -qq.y, -qq.z, -qq.w)
	return rad_to_deg(2.0 * acos(clampf(qq.w, -1.0, 1.0)))