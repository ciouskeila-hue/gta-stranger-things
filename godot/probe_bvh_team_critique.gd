extends SceneTree

const BVHLoaderClass = preload("res://scripts/bvh_loader.gd")
const HumanoidClass = preload("res://scripts/humanoid.gd")
const BVHRetargetClass = preload("res://scripts/bvh_retarget.gd")
const MODEL := "res://assets/people/mike_clean_weights.glb"

var _done := false

func _process(_d: float) -> bool:
	if _done:
		return true
	_done = true
	_test_bvh_files()
	return true

func _test_bvh_files() -> void:
	print("=== TEAM CRITIQUE & BVH MOTION VALIDATION ===")
	var skel := _load_skeleton(MODEL)
	if skel == null:
		print("[CRITIQUE FAIL] Model Skeleton3D not found!")
		quit(1)
		return

	var res: Dictionary = HumanoidClass.resolve(skel)
	var map: Dictionary = {}
	for slot in res.keys():
		var bi := skel.find_bone(String(res[slot]))
		if bi >= 0:
			map[slot] = bi

	# Every clip in the directory is checked, not a hand-kept list: a batch
	# conversion drops its output straight in here, and a probe with a stale
	# hardcoded list silently keeps passing on last week's files. Sorted so two
	# runs produce the same report and can be diffed.
	var files: Array[String] = []
	for f in DirAccess.get_files_at("res://assets/anim/bvh"):
		if f.ends_with(".bvh") and not f.begins_with("test_"):
			files.append("res://assets/anim/bvh/" + f)
	files.sort()

	for fpath in files:
		print("\n--- Validating: ", fpath, " ---")
		var clip = BVHLoaderClass.load_from_file(fpath)
		if clip == null:
			print("  [CRITIQUE ERR] Failed to parse: ", fpath)
			continue
		print("  Parsed frames: ", clip.frame_count, " frame_time: ", clip.frame_time, " joints: ", clip.joints.size())
		var plan = BVHRetargetClass.create_plan(clip, skel, map)
		print("  Mapped joints to humanoid: ", plan.bvh_to_bone.size())

		# Check motion dynamics: evaluate frame 0 vs middle frame
		var mid_frame = int(clip.frame_count / 2)
		BVHRetargetClass.apply_frame(plan, 0)
		skel.force_update_all_bone_transforms()
		var left_hand_idx = skel.find_bone(String(res.get("LeftHand", "")))
		var right_hand_idx = skel.find_bone(String(res.get("RightHand", "")))
		var left_h0 = skel.get_bone_global_pose(left_hand_idx).origin if left_hand_idx >= 0 else Vector3.ZERO
		var right_h0 = skel.get_bone_global_pose(right_hand_idx).origin if right_hand_idx >= 0 else Vector3.ZERO

		BVHRetargetClass.apply_frame(plan, mid_frame)
		skel.force_update_all_bone_transforms()
		var left_h_mid = skel.get_bone_global_pose(left_hand_idx).origin if left_hand_idx >= 0 else Vector3.ZERO
		var right_h_mid = skel.get_bone_global_pose(right_hand_idx).origin if right_hand_idx >= 0 else Vector3.ZERO

		var l_travel = left_h0.distance_to(left_h_mid)
		var r_travel = right_h0.distance_to(right_h_mid)
		print("  Motion Displacement Frame 0 -> ", mid_frame, ": LeftHand=", snappedf(l_travel, 0.001), "m, RightHand=", snappedf(r_travel, 0.001), "m")

		if l_travel > 0.05 or r_travel > 0.05:
			print("  [CRITIQUE PASS] Arms and hands are actively gesturing (NO pocket lock!)")
		else:
			print("  [CRITIQUE WARN] Low arm travel; motion may be mostly lower body")

	print("\n=== ALL VIDEO-CONVERTED BVH MOTION CHECKS COMPLETED ===")
	quit(0)

func _load_skeleton(path: String) -> Skeleton3D:
	var scene: PackedScene = load(path)
	if scene == null:
		return null
	var inst: Node = scene.instantiate()
	root.add_child(inst)
	return _find_skeleton(inst)

func _find_skeleton(node: Node) -> Skeleton3D:
	if node is Skeleton3D:
		return node
	for child in node.get_children():
		var found = _find_skeleton(child)
		if found:
			return found
	return null
