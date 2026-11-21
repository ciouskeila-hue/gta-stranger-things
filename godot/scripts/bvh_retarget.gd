class_name BVHRetarget
extends RefCounted
## Drives a project rig from a BVH motion-capture clip.
##
## THE FORMULA, AND WHY IT IS THE ONLY ONE THAT WORKS HERE
##
## The BVH's skeleton and the project's rigs do not share a rest pose. Measured on
## this project: local rest rotations disagree by 75.9 degrees on average and by a
## full 180 degrees on the legs. Any local-space transfer therefore rotates about
## the wrong axis. What is shared is WORLD space, so the transfer is a world-space
## deviation:
##
##     deviation(t)   = src_global(t) * src_global(rest)^-1
##     target_global  = deviation(t) * target_global_rest
##     target_local   = parent_global(t)^-1 * target_global
##
## The invariant that proves it: feed the source's own rest pose in and the rig
## must return to ITS rest pose. Measured on Mike: 0.04 degrees (float noise).
## Every incorrect variant measured 180 or 90 degrees here.
##
## ORDERING MATTERS. `target_local` needs the parent's global pose AT THE SAME
## FRAME, so the bones are resolved parent-first. Writing children before parents
## mixes a frame-N child with a frame-N-1 parent and shears the limb — silently,
## because every individual angle still looks sane.

const BVHLoaderClass = preload("res://scripts/bvh_loader.gd")

## Map keys ordered longest-first, built on first use. A static initializer that
## reads the const below would depend on declaration order; this cannot.
static var _keys_by_len: Array = []

static func _keys_longest_first() -> Array:
	if _keys_by_len.is_empty():
		_keys_by_len = BVH_TO_SLOT.keys()
		_keys_by_len.sort_custom(func(a, b): return String(a).length() > String(b).length())
	return _keys_by_len


const BVH_TO_SLOT := {
	"Hips": "Hips",
	"Pelvis": "Hips",
	"Spine": "Spine",
	"Spine1": "Chest",
	"Chest": "Chest",
	"Spine2": "UpperChest",
	"Spine3": "UpperChest",
	"Neck": "Neck",
	"Head": "Head",

	"LeftShoulder": "LeftShoulder",
	"LeftCollar": "LeftShoulder",
	"LeftArm": "LeftUpperArm",
	"LeftForeArm": "LeftLowerArm",
	"LeftHand": "LeftHand",

	"RightShoulder": "RightShoulder",
	"RightCollar": "RightShoulder",
	"RightArm": "RightUpperArm",
	"RightForeArm": "RightLowerArm",
	"RightHand": "RightHand",

	"LeftUpLeg": "LeftUpperLeg",
	"LeftLeg": "LeftLowerLeg",
	"LeftFoot": "LeftFoot",
	"LeftToeBase": "LeftToes",
	"LeftToe": "LeftToes",

	"RightUpLeg": "RightUpperLeg",
	"RightLeg": "RightLowerLeg",
	"RightFoot": "RightFoot",
	"RightToeBase": "RightToes",
	"RightToe": "RightToes",

	# ---- SMPL-X (ExMR, AMASS exports) --------------------------------------
	# Lowercase with underscores, and its limb chain sits one joint FURTHER
	# OUT than Mixamo's: `left_collar` is the clavicle, but `left_shoulder`
	# is the upper arm, `left_elbow` the forearm and `left_wrist` the hand.
	# Legs likewise: `left_hip`/`left_knee`/`left_ankle`/`left_foot`.
	#
	# Matched through the generic table this is not merely incomplete, it is
	# WRONG: the substring pass binds `left_shoulder` to the clavicle target,
	# so the entire arm rotates about the shoulder girdle instead of the
	# shoulder joint -- a pose that looks plausible in a still and shears the
	# arm through the torso as soon as it lifts. Exact entries therefore, and
	# they must come before the substring pass ever sees the name.
	"pelvis": "Hips",
	"spine1": "Chest",
	"spine2": "UpperChest",
	"spine3": "UpperChest",
	"neck": "Neck",
	"head": "Head",
	"jaw": "Jaw",
	"left_collar": "LeftShoulder",
	"left_shoulder": "LeftUpperArm",
	"left_elbow": "LeftLowerArm",
	"left_wrist": "LeftHand",
	"right_collar": "RightShoulder",
	"right_shoulder": "RightUpperArm",
	"right_elbow": "RightLowerArm",
	"right_wrist": "RightHand",
	"left_hip": "LeftUpperLeg",
	"left_knee": "LeftLowerLeg",
	"left_ankle": "LeftFoot",
	"left_foot": "LeftToes",
	"right_hip": "RightUpperLeg",
	"right_knee": "RightLowerLeg",
	"right_ankle": "RightFoot",
	"right_foot": "RightToes",
	"left_eye_smplhf": "LeftEye",
	"right_eye_smplhf": "RightEye",

	# ---- Uthana / Unreal Humanoid (Text-to-Motion) --------------------------
	"spine_01": "Spine",
	"spine_02": "Chest",
	"spine_03": "UpperChest",
	"spine_04": "UpperChest",
	"spine_05": "UpperChest",
	"neck_01": "Neck",
	"neck_02": "Neck",
	"clavicle_l": "LeftShoulder",
	"upperarm_l": "LeftUpperArm",
	"lowerarm_l": "LeftLowerArm",
	"hand_l": "LeftHand",
	"clavicle_r": "RightShoulder",
	"upperarm_r": "RightUpperArm",
	"lowerarm_r": "RightLowerArm",
	"hand_r": "RightHand",
	"thigh_l": "LeftUpperLeg",
	"calf_l": "LeftLowerLeg",
	"foot_l": "LeftFoot",
	"ball_l": "LeftToes",
	"thigh_r": "RightUpperLeg",
	"calf_r": "RightLowerLeg",
	"foot_r": "RightFoot",
	"ball_r": "RightToes",

	# CMU's own spine spelling, resolved BEFORE the generic table below.
	#
	# Its tree is Hips -> LowerBack -> Spine -> Spine1 -> Neck -> Neck1 -> Head:
	# the same THREE spine segments this rig has, spelled differently and with a
	# Neck1 above the Neck. A name table cannot express that — `Spine` means the
	# first segment on Mixamo and the second on CMU — so this is resolved by
	# POSITION in the chain, in `_spine_slots`, and the entries below exist only
	# so the substring fallback never reaches them. Measured without it, on
	# 18_08.bvh: `Neck1` matched `contains("Neck")` and bound to the same target
	# bone as `Neck`, so one bone was driven by two joints; the visible defect
	# was a 175-degree snap of `neck` between two consecutive samples of a clip
	# whose own channels change smoothly.
	"LowerBack": "",
	"Neck1": "",
}


class RetargetPlan:
	var bvh_clip: RefCounted
	var skel: Skeleton3D
	var bvh_rest_globals: Array[Transform3D] = []
	## BVH joint index -> target bone index.
	var bvh_to_bone: Dictionary = {}
	## Target bone index -> BVH joint index (the inverse, for position carry).
	var bone_to_joint: Dictionary = {}
	var slot_to_bone: Dictionary = {}
	## Bone indices in parent-before-child order, restricted to mapped bones.
	var bone_order: Array[int] = []
	## Seconds to skip at the head of the clip. Capture files commonly open with a
	## synthetic reference frame (CMU's is a zeroed T-pose) before the performance
	## begins; playing from 0 pops the body for one frame. Measured on 18_08.bvh:
	## the neck reads 171 degrees away from frame 1, and 0.3-0.6 degrees between
	## every pair after it.
	var start_time := 0.0


static func create_plan(clip: RefCounted, skel: Skeleton3D, bone_map: Dictionary) -> RetargetPlan:
	var plan := RetargetPlan.new()
	plan.bvh_clip = clip
	plan.skel = skel
	if clip == null or skel == null:
		return plan

	# NOTE ON ORDER: `_find_start` below detects a synthetic leading frame and
	# makes it the clip's rest pose. Repairing first would interpolate that
	# frame away, the detector would then find nothing discontinuous, `start_time`
	# would collapse to 0, and EVERY clip would report the synthetic T-pose as
	# its own motion — measured as a 32-degree rest deviation and a 175-degree
	# jump on frame 1, on all 25 clips. So the start is found first and the
	# repair is told to leave everything up to it alone.

	plan.bvh_rest_globals.resize(clip.joints.size())
	for i in range(clip.joints.size()):
		var j = clip.joints[i]
		var local_t := Transform3D(Basis.IDENTITY, j.offset * 0.01)
		if j.parent_index >= 0 and j.parent_index < i:
			plan.bvh_rest_globals[i] = plan.bvh_rest_globals[j.parent_index] * local_t
		else:
			plan.bvh_rest_globals[i] = local_t

	var spine := _spine_slots(clip)

	for j_idx in range(clip.joints.size()):
		var j_name: String = clip.joints[j_idx].name
		# End sites are not bones; they exist only to give a leaf length.
		if j_name.to_lower().ends_with("_end") or j_name.to_lower() == "endsite":
			continue
		# The spine chain is decided by POSITION, not by name; see _spine_slots.
		var slot_name := String(spine.get(j_idx, ""))
		if slot_name.is_empty():
			slot_name = String(BVH_TO_SLOT.get(j_name, ""))
		if slot_name.is_empty():
			# Substring fallback. Longest key first, because a shorter key that
			# happens to be a prefix would otherwise claim the joint: `Spine` would
			# win over `Spine2` on a file that spells the chest that way.
			for k in _keys_longest_first():
				if j_name.to_lower().contains(String(k).to_lower()):
					slot_name = String(BVH_TO_SLOT[k])
					break
		if slot_name.is_empty():
			continue
		var b_idx: int = int(bone_map.get(slot_name, -1))
		if b_idx < 0:
			continue
		# FIRST WINS. Two joints resolving to one bone means one of them silently
		# overwrites the other, in dictionary order — the class of bug that shows
		# up as a lone limb snapping while everything else is smooth. Measured on
		# CMU 18_08.bvh: `Neck` and `Neck1` both bound to `neck`, producing a
		# 175-degree snap between samples. Keep the joint nearest the root.
		if plan.bone_to_joint.has(b_idx):
			continue
		plan.bvh_to_bone[j_idx] = b_idx
		plan.bone_to_joint[b_idx] = j_idx
		plan.slot_to_bone[slot_name] = b_idx

	# Parent-before-child order over the target skeleton. Depth is computed by
	# walking up `get_bone_parent`, which is cheap and cannot misfire the way an
	# ad-hoc "sort by index" does on rigs whose bone array is not in tree order.
	var depths: Dictionary = {}
	for b in plan.bvh_to_bone.values():
		var d := 0
		var p := skel.get_bone_parent(b)
		while p >= 0 and d < 256:
			d += 1
			p = skel.get_bone_parent(p)
		depths[b] = d
	var order: Array[int] = []
	for b in plan.bvh_to_bone.values():
		order.append(b)
	order.sort_custom(func(a, b): return int(depths[a]) < int(depths[b]))
	plan.bone_order = order
	plan.start_time = _find_start(clip, plan)

	# Now repair, skipping the synthetic lead frame so the reference pose the
	# rest invariant depends on survives untouched.
	var first_real := 1 if plan.start_time > 0.0 else 0
	clip.spikes_repaired = BVHLoaderClass.repair_outliers(clip, first_real)

	if plan.start_time > 0.0:
		# THE FILE'S REFERENCE FRAME IS ITS REST.
		#
		# `bvh_rest_globals` was built from OFFSETs with identity rotations, which
		# assumes "rest" means "every channel zero". CMU's synthetic frame 0 is
		# not zero: its spine chain carries a built-in -16/+21/+11 degree bend and
		# its legs +-21 degrees of stance. Treating zero as rest therefore bakes
		# that bend in as constant motion — measured as a residual 21 degrees of
		# thigh and 32 degrees of head offset that never goes away, on every
		# frame, in every clip.
		#
		# When a synthetic frame exists, its own globals ARE the neutral pose, so
		# that is what the deviation is measured from. The invariant then reads
		# 0.0 degrees instead of 32, and playing the clip from the first real
		# frame starts the body exactly where the performance starts.
		plan.bvh_rest_globals = _globals_at(clip, 0.0)
	return plan


## Source-skeleton global transforms at time `t`, by joint index.
static func _globals_at(clip: RefCounted, t: float) -> Array[Transform3D]:
	var out: Array[Transform3D] = []
	out.resize(clip.joints.size())
	for i in range(clip.joints.size()):
		var lt: Transform3D = clip.sample_joint_local_transform(i, t)
		var p: int = clip.joints[i].parent_index
		if p >= 0 and p < i:
			out[i] = out[p] * lt
		else:
			out[i] = lt
	return out


## Skip a synthetic leading frame, if the file has one.
##
## The test is a discontinuity, not a heuristic about file brands: the first
## frame is dropped only when the SECOND frame differs from it by more than 60
## degrees on any mapped joint while the frames after that are calm. A real
## performance never opens with a 60-degree teleport, so this cannot eat motion.
static func _find_start(clip: RefCounted, plan: RetargetPlan) -> float:
	if clip == null or clip.motion_data.size() < 3:
		return 0.0
	var dt: float = float(clip.frame_time)
	var first := _max_joint_delta(clip, 0.0, dt)
	if first <= 60.0:
		return 0.0
	# Confirm the rest of the clip is continuous before trusting the call.
	var after := _max_joint_delta(clip, dt, dt * 2.0)
	if after > 30.0:
		return 0.0
	return dt


static func _max_joint_delta(clip: RefCounted, t0: float, t1: float) -> float:
	var worst := 0.0
	for i in range(clip.joints.size()):
		var a: Transform3D = clip.sample_joint_local_transform(i, t0)
		var b: Transform3D = clip.sample_joint_local_transform(i, t1)
		var qa := a.basis.get_rotation_quaternion().normalized()
		var qb := b.basis.get_rotation_quaternion().normalized()
		var d := qa.inverse() * qb
		if d.w < 0.0:
			d = Quaternion(-d.x, -d.y, -d.z, -d.w)
		worst = maxf(worst, rad_to_deg(2.0 * acos(clampf(d.w, -1.0, 1.0))))
	return worst


## Joint index -> spine slot, for the spine chain of THIS clip.
##
## The spine is the one chain whose joint COUNT varies between capture rigs
## while the meaning does not: Mixamo has Hips/Spine/Spine1/Spine2, CMU has
## Hips/LowerBack/Spine/Spine1, BVH exports from ExMR have their own. Matching
## by name therefore either double-books a target bone or leaves a segment
## unspoken, and both look the same from outside — a torso that bends wrong.
##
## So the chain is walked by POSITION: from the hips, follow the single
## non-limb child upward, over the joints whose name contains "spine",
## "lowerback", "chest" or "abdomen", and spread the ones found across the
## target's spine slots in order. A three-segment chain and a four-segment chain
## both land in the same three targets: the last always takes the deepest slot,
## so the shoulders never end up under a bone that only the hips should move.
static func _spine_slots(clip: RefCounted) -> Dictionary:
	var out: Dictionary = {}
	if clip == null:
		return out
	var hips := int(clip.joint_map.get("Hips", clip.joint_map.get("Pelvis", clip.joint_map.get("pelvis", -1))))
	if hips < 0:
		return out
	var chain: Array[int] = []
	var cur := hips
	for _guard in range(8):
		var next := -1
		for c in clip.joints[cur].children:
			var nm := String(clip.joints[c].name).to_lower()
			# Skip the limbs: hips carry both legs and both hip helpers, and the
			# spine is the only child whose name reads as torso.
			if nm.contains("leg") or nm.contains("thigh") or nm.contains("hip") \
					or nm.contains("shoulder") or nm.contains("arm") or nm.contains("neck"):
				continue
			next = c
			break
		if next < 0:
			break
		var nnm := String(clip.joints[next].name).to_lower()
		if not (nnm.contains("spine") or nnm.contains("lowerback") or nnm.contains("chest")
				or nnm.contains("abdomen") or nnm.contains("torso")):
			break
		chain.append(next)
		cur = next
	if chain.is_empty():
		return out
	# Spread across the three target slots, last segment into the last slot.
	var slots := ["Spine", "Chest", "UpperChest"]
	var n := chain.size()
	for i in n:
		var slot: String
		if n >= 3:
			slot = slots[mini(i, 2)] if i < 2 else "UpperChest"
		elif n == 2:
			slot = "Spine" if i == 0 else "UpperChest"
		else:
			slot = "Chest"
		out[chain[i]] = slot
	return out


## Every mapped bone's desired GLOBAL transform at time `t`, keyed by bone index.
##
## This is the form `rig.gd` consumes: the project's mocap layer writes global
## pose OVERRIDES so it can blend against the procedural pose, and a BVH clip is
## just another source of the same kind of answer. `apply_frame` below is this
## function plus the local conversion, for probes and for anyone who wants plain
## bone poses instead.
static func global_poses(plan: RetargetPlan, t: float, pose_scale: float = 1.0) -> Dictionary:
	var out: Dictionary = {}
	if plan == null or plan.skel == null or plan.bvh_clip == null:
		return out
	var clip = plan.bvh_clip
	var skel: Skeleton3D = plan.skel
	if clip.joints.is_empty():
		return out
	t += plan.start_time

	# 1. Forward kinematics on the SOURCE skeleton, at this frame.
	var cur_globals: Array[Transform3D] = []
	cur_globals.resize(clip.joints.size())
	for i in range(clip.joints.size()):
		var local_t: Transform3D = clip.sample_joint_local_transform(i, t)
		var p_idx: int = clip.joints[i].parent_index
		if p_idx >= 0 and p_idx < i:
			cur_globals[i] = cur_globals[p_idx] * local_t
		else:
			cur_globals[i] = local_t

	# 2. Deviation -> target global rotation, and the joint position carried by
	#    the parent's own transformed rest. Bones are visited parent-first so the
	#    position of a parent is already final when a child asks for it.
	for b_idx in plan.bone_order:
		var j_idx := _joint_for_bone(plan, b_idx)
		if j_idx < 0:
			continue
		var q_src_rest := plan.bvh_rest_globals[j_idx].basis.get_rotation_quaternion().normalized()
		var q_src_cur := cur_globals[j_idx].basis.get_rotation_quaternion().normalized()
		var deviation := q_src_cur * q_src_rest.inverse()
		# A clip shot on a 1.80 m actor swings further than a 1.45 m body can.
		# Scaling a rotation is not a thing, so the deviation is slerped toward
		# identity — the swing shrinks, the pose stays a pose.
		if pose_scale < 0.999:
			deviation = Quaternion.IDENTITY.slerp(deviation, clampf(pose_scale, 0.0, 1.0))
		var grest := skel.get_bone_global_rest(b_idx)
		var basis := Basis(deviation * grest.basis.get_rotation_quaternion().normalized())
		var at := grest.origin
		var p_bone := skel.get_bone_parent(b_idx)
		if p_bone >= 0 and out.has(p_bone):
			at = (out[p_bone] as Transform3D) \
				* (skel.get_bone_global_rest(p_bone).affine_inverse() * grest.origin)
		out[b_idx] = Transform3D(basis, at)
	return out


static func _joint_for_bone(plan: RetargetPlan, b: int) -> int:
	return int(plan.bone_to_joint.get(b, -1))


## Duration a caller should play: the clip's own, minus the skipped head frame.
static func playable_duration(plan: RetargetPlan) -> float:
	if plan == null or plan.bvh_clip == null:
		return 0.0
	return maxf(plan.bvh_clip.get_duration() - plan.start_time, 0.0)


static func apply_frame(plan: RetargetPlan, t: float, weight: float = 1.0) -> void:
	if plan == null or plan.skel == null or plan.bvh_clip == null or weight <= 0.0:
		return

	var clip = plan.bvh_clip
	var skel: Skeleton3D = plan.skel
	if clip.joints.is_empty():
		return
	t += plan.start_time

	# 1. Forward kinematics on the SOURCE skeleton, at this frame.
	var cur_globals: Array[Transform3D] = []
	cur_globals.resize(clip.joints.size())
	for i in range(clip.joints.size()):
		var local_t: Transform3D = clip.sample_joint_local_transform(i, t)
		var p_idx: int = clip.joints[i].parent_index
		if p_idx >= 0 and p_idx < i:
			cur_globals[i] = cur_globals[p_idx] * local_t
		else:
			cur_globals[i] = local_t

	# 2. Desired target global rotation for every mapped bone.
	var want: Dictionary = {}
	for j_idx in plan.bvh_to_bone.keys():
		var b_idx: int = plan.bvh_to_bone[j_idx]
		var q_src_rest := plan.bvh_rest_globals[j_idx].basis.get_rotation_quaternion().normalized()
		var q_src_cur := cur_globals[j_idx].basis.get_rotation_quaternion().normalized()
		var deviation := q_src_cur * q_src_rest.inverse()
		var q_tgt_rest := skel.get_bone_global_rest(b_idx).basis.get_rotation_quaternion().normalized()
		want[b_idx] = (deviation * q_tgt_rest).normalized()

	# 3. Convert to local, parent-first, using the DESIRED parent — not whatever
	#    the skeleton happens to hold, which may still be last frame's value.
	for b_idx in plan.bone_order:
		if not want.has(b_idx):
			continue
		var p_bone := skel.get_bone_parent(b_idx)
		var p_glob: Quaternion
		if p_bone >= 0 and want.has(p_bone):
			p_glob = want[p_bone]
		elif p_bone >= 0:
			p_glob = skel.get_bone_global_pose(p_bone).basis.get_rotation_quaternion().normalized()
		else:
			p_glob = Quaternion.IDENTITY
		var q_local: Quaternion = (p_glob.inverse() * (want[b_idx] as Quaternion)).normalized()
		var cur_pose_q := skel.get_bone_pose_rotation(b_idx)
		skel.set_bone_pose_rotation(b_idx, cur_pose_q.slerp(q_local, weight))


## Root translation, in metres, of the BVH's hips at time `t` relative to the
## clip's first frame. Callers that want foot-locked locomotion add this to the
## character's position instead of letting the joint offsets drift it.
static func root_delta(plan: RetargetPlan, t: float) -> Vector3:
	if plan == null or plan.bvh_clip == null or plan.bvh_clip.joints.is_empty():
		return Vector3.ZERO
	var clip = plan.bvh_clip
	var hip := int(clip.joint_map.get("Hips", 0))
	return clip.sample_joint_local_transform(hip, t).origin \
		- clip.sample_joint_local_transform(hip, 0.0).origin