class_name Humanoid
extends RefCounted
## The free unified skeleton standard this project animates against.
##
## Godot ships `SkeletonProfileHumanoid`: a fixed 56-bone description of a human
## — Root, Hips, Spine, Chest, UpperChest, Neck, Head, both eyes, Jaw, three
## joints per finger, toes. It costs nothing and needs no third-party tool. It is
## not a model format; it is the *contract*. Every rig in the project is mapped
## onto it by name, and from then on the animation code has one vocabulary:
## `LeftHand` means LeftHand on every character, whatever the artist called the
## bone in Blender.
##
## Measured against the rigs actually in this project:
##     mike        20 bones  -> mapped 21/56 (jaw synthesized at load)
##     hopper      88 bones  -> mapped 56/56
##     eleven      88 bones  -> mapped 56/56
##     carla       88 bones  -> mapped 56/56
##     soldier     25 bones  -> mapped 23/56
##     demogorgon  27 bones  -> mapped 22/56
## A rig with no finger or facial bones is a limitation of the ASSET, not of the
## mapping: those slots stay empty rather than being filled with a guess. A wrong
## finger mapping is worse than an absent one — retargeting "ThumbDistal" onto a
## forearm silently twists the whole hand.
##
## Verified end to end by probe_foreign_rig.gd: the hopper mesh with every bone
## renamed into Mixamo's scheme still maps 53/56, still drives 15/16 IK joints,
## and still gestures and curls its fingers. That is the test that matters —
## before the map existed, such a rig built with no error and then animated
## nothing at all.

## Standard slot -> the name THIS PROJECT's animation code uses for it.
##
## This is the other half of the contract. The standard says "LeftHand"; the
## procedural IK in rig.gd has always said "hand_l". Without this table the two
## vocabularies only agree by luck — and they did agree by luck, because the
## three photogrammetry scans happen to be named exactly that way. A model from
## anywhere else would have silently animated nothing. Now the slot is the
## pivot: local name -> slot -> project name.
const CANON := {
	"Root": "root",
	"Hips": "hip", "Spine": "spine_01", "Chest": "spine_02",
	"UpperChest": "spine_03", "Neck": "neck", "Head": "head",
	"LeftEye": "eye_l", "RightEye": "eye_r", "Jaw": "jaw",

	"LeftShoulder": "shoulder_l", "LeftUpperArm": "upperarm_l",
	"LeftLowerArm": "lowerarm_l", "LeftHand": "hand_l",
	"RightShoulder": "shoulder_r", "RightUpperArm": "upperarm_r",
	"RightLowerArm": "lowerarm_r", "RightHand": "hand_r",

	"LeftUpperLeg": "upperleg_l", "LeftLowerLeg": "lowerleg_l",
	"LeftFoot": "foot_l", "LeftToes": "ball_l",
	"RightUpperLeg": "upperleg_r", "RightLowerLeg": "lowerleg_r",
	"RightFoot": "foot_r", "RightToes": "ball_r",
}

## Standard slot -> every local bone name that has been observed to mean it.
## Order matters: the first match wins, so the canonical spelling comes first.
##
## Beyond this project's own naming, the table covers the schemes a downloaded
## or web-generated character actually arrives with: Mixamo (with or without the
## `mixamorig:` prefix), Unreal's mannequin, and Rigify's deform bones. Those
## three are the overwhelming majority of free humanoid assets, and a model that
## matches one of them now animates with no editing at all.
##
## Deliberately NOT auto-detected: skeletons whose bone names carry no meaning
## (`Bone.001`, `mixamorig:J_Bip_C_UpperArm`). Guessing there is worse than
## refusing — see the note at the top of this file.
const ALIASES := {
	"Root": ["root", "reference"],
	"Hips": ["hip", "hips", "pelvis", "bip01_pelvis", "c_root"],
	"Spine": ["spine_01", "spine", "spine1", "spine_1", "abdomen"],
	"Chest": ["spine_02", "chest", "spine2", "spine_2", "spine_001"],
	"UpperChest": ["spine_03", "upper_chest", "spine3", "spine_3", "spine_002"],
	"Neck": ["neck", "neck_01"],
	"Head": ["head"],
	"LeftEye": ["eye_l", "lefteye", "eye_left"],
	"RightEye": ["eye_r", "righteye", "eye_right"],
	"Jaw": ["jaw", "jaws", "chin"],

	"LeftShoulder": ["shoulder_l", "clavicle_l", "leftshoulder", "left_shoulder",
		"l_clavicle"],
	"LeftUpperArm": ["upperarm_l", "leftarm", "left_arm", "upper_arm_l",
		"l_upperarm", "arm_l"],
	"LeftLowerArm": ["lowerarm_l", "forearm_l", "leftforearm", "left_forearm",
		"lower_arm_l", "l_forearm", "elbow_l"],
	"LeftHand": ["hand_l", "lefthand", "left_hand", "l_hand", "wrist_l"],
	"RightShoulder": ["shoulder_r", "clavicle_r", "rightshoulder", "right_shoulder",
		"r_clavicle"],
	"RightUpperArm": ["upperarm_r", "rightarm", "right_arm", "upper_arm_r",
		"r_upperarm", "arm_r"],
	"RightLowerArm": ["lowerarm_r", "forearm_r", "rightforearm", "right_forearm",
		"lower_arm_r", "r_forearm", "elbow_r"],
	"RightHand": ["hand_r", "righthand", "right_hand", "r_hand", "wrist_r"],

	"LeftUpperLeg": ["upperleg_l", "thigh_l", "leftupleg", "left_up_leg",
		"leftupperleg", "left_upper_leg", "l_thigh"],
	"LeftLowerLeg": ["lowerleg_l", "shin_l", "calf_l", "leftleg", "left_leg",
		"l_shin", "knee_l"],
	"LeftFoot": ["foot_l", "leftfoot", "left_foot", "l_foot", "ankle_l"],
	"LeftToes": ["ball_l", "toe_l", "lefttoebase", "left_toe_base", "toe_base_l"],
	"RightUpperLeg": ["upperleg_r", "thigh_r", "rightupleg", "right_up_leg",
		"rightupperleg", "right_upper_leg", "r_thigh"],
	"RightLowerLeg": ["lowerleg_r", "shin_r", "calf_r", "rightleg", "right_leg",
		"r_shin", "knee_r"],
	"RightFoot": ["foot_r", "rightfoot", "right_foot", "r_foot", "ankle_r"],
	"RightToes": ["ball_r", "toe_r", "righttoebase", "right_toe_base", "toe_base_r"],

	"LeftThumbMetacarpal": ["thumb_01_l", "lefthandthumb1", "left_hand_thumb_1"],
	"LeftThumbProximal": ["thumb_02_l", "lefthandthumb2", "left_hand_thumb_2"],
	"LeftThumbDistal": ["thumb_03_l", "lefthandthumb3", "left_hand_thumb_3"],
	"LeftIndexProximal": ["index_01_l", "lefthandindex1", "left_hand_index_1"],
	"LeftIndexIntermediate": ["index_02_l", "lefthandindex2", "left_hand_index_2"],
	"LeftIndexDistal": ["index_03_l", "lefthandindex3", "left_hand_index_3"],
	"LeftMiddleProximal": ["middle_01_l", "lefthandmiddle1", "left_hand_middle_1"],
	"LeftMiddleIntermediate": ["middle_02_l", "lefthandmiddle2", "left_hand_middle_2"],
	"LeftMiddleDistal": ["middle_03_l", "lefthandmiddle3", "left_hand_middle_3"],
	"LeftRingProximal": ["ring_01_l", "lefthandring1", "left_hand_ring_1"],
	"LeftRingIntermediate": ["ring_02_l", "lefthandring2", "left_hand_ring_2"],
	"LeftRingDistal": ["ring_03_l", "lefthandring3", "left_hand_ring_3"],
	"LeftLittleProximal": ["pinky_01_l", "little_01_l", "lefthandpinky1",
		"left_hand_pinky_1"],
	"LeftLittleIntermediate": ["pinky_02_l", "little_02_l", "lefthandpinky2",
		"left_hand_pinky_2"],
	"LeftLittleDistal": ["pinky_03_l", "little_03_l", "lefthandpinky3",
		"left_hand_pinky_3"],

	"RightThumbMetacarpal": ["thumb_01_r", "righthandthumb1", "right_hand_thumb_1"],
	"RightThumbProximal": ["thumb_02_r", "righthandthumb2", "right_hand_thumb_2"],
	"RightThumbDistal": ["thumb_03_r", "righthandthumb3", "right_hand_thumb_3"],
	"RightIndexProximal": ["index_01_r", "righthandindex1", "right_hand_index_1"],
	"RightIndexIntermediate": ["index_02_r", "righthandindex2", "right_hand_index_2"],
	"RightIndexDistal": ["index_03_r", "righthandindex3", "right_hand_index_3"],
	"RightMiddleProximal": ["middle_01_r", "righthandmiddle1", "right_hand_middle_1"],
	"RightMiddleIntermediate": ["middle_02_r", "righthandmiddle2", "right_hand_middle_2"],
	"RightMiddleDistal": ["middle_03_r", "righthandmiddle3", "right_hand_middle_3"],
	"RightRingProximal": ["ring_01_r", "righthandring1", "right_hand_ring_1"],
	"RightRingIntermediate": ["ring_02_r", "righthandring2", "right_hand_ring_2"],
	"RightRingDistal": ["ring_03_r", "righthandring3", "right_hand_ring_3"],
	"RightLittleProximal": ["pinky_01_r", "little_01_r", "righthandpinky1",
		"right_hand_pinky_1"],
	"RightLittleIntermediate": ["pinky_02_r", "little_02_r", "righthandpinky2",
		"right_hand_pinky_2"],
	"RightLittleDistal": ["pinky_03_r", "little_03_r", "righthandpinky3",
		"right_hand_pinky_3"],
}


## Fold a bone name to the form the alias table is matched against.
##
## Three real-world habits have to be erased before any comparison works:
## Mixamo prefixes every bone with `mixamorig:`, Blender exports that as
## `mixamorig:LeftArm` or drops the colon entirely, and Rigify prefixes its
## deform bones with `DEF-`. Without this, "LeftArm" and "mixamorig:LeftArm"
## are different bones and one of the two most common free asset types fails to
## map at all.
## Frame-rate independent smoothing weight, in [0, 1].
##
## The project used `clampf(dt * k, 0, 1)` in 20 places, and on the hardware this
## game targets that is not smoothing at all: at the measured 7.5 fps dt = 0.133,
## so every term with k <= 7.5 evaluated to exactly 1.0 — the value TELEPORTED to
## its target every frame and the easing did nothing. That is the mechanical
## reason motion read as "not smooth" even where the animation curve was right.
##
## `1 - exp(-k*dt)` approaches the same rate for small dt (they agree to first
## order) but never reaches 1, so it keeps working at any frame rate and gives
## the same half-life whether the frame took 8 ms or 133 ms. Clamped only to
## guard float noise.
static func ease_w(dt: float, k: float) -> float:
	return clampf(1.0 - exp(-maxf(k, 0.0) * maxf(dt, 0.0)), 0.0, 1.0)


static func norm(name: String) -> String:
	var s := name.strip_edges().to_lower()
	var colon := s.rfind(":")
	if colon >= 0:
		s = s.substr(colon + 1)
	var bar := s.rfind("|")
	if bar >= 0:
		s = s.substr(bar + 1)
	if s.begins_with("def-"):
		s = s.substr(4)
	s = s.replace(".", "_").replace("-", "_").replace(" ", "_")
	while s.contains("__"):
		s = s.replace("__", "_")
	return s

## Tip bones the animation reads but the standard does not describe.
##
## `_read_rest` derives a bone's direction as "toward my child", and `_aim` skips
## any bone with no direction. So the mouth and the head both NEED their tip: the
## jaw's tip is the chin and the head's tip is the crown. The standard has no slot
## for either, so they get their own table. A rig with no tip still works — the
## direction falls back to the parent's — it just aims less well.
const TIP_ALIASES := {
	"head_end": ["head_end", "headtop_end", "head_top_end", "head_tip", "headend"],
	"jaw_end": ["jaw_end", "jawend", "jaw_tip", "chintip", "chin_end"],
}

## Project name -> the local bone name, for slots the standard has no slot for.
static func resolve_tips(skel: Skeleton3D) -> Dictionary:
	var exact := {}
	var folded := {}
	for i in skel.get_bone_count():
		var nm := String(skel.get_bone_name(i))
		exact[nm] = nm
		var f := norm(nm)
		if not folded.has(f):
			folded[f] = nm
	var out := {}
	for proj in TIP_ALIASES.keys():
		for cand in TIP_ALIASES[proj]:
			if exact.has(cand):
				out[proj] = cand
				break
			var fc := norm(String(cand))
			if folded.has(fc):
				out[proj] = folded[fc]
				break
	return out


## The four digits that make a fist, per side, as standard-name stems. The thumb
## is handled on its own because it closes across the palm instead of into it.
const DIGITS := ["Index", "Middle", "Ring", "Little"]
## How much of the total curl each joint in a digit takes. The knuckle does most
## of the work and the tip the least, which is what a hand wrapped round a grip
## actually looks like; an even split folds the fingertip into the palm.
const CURL_SHARE := [0.55, 0.30, 0.15]
const THUMB_SHARE := [0.35, 0.40, 0.25]
## Radians at full curl for the knuckle joint. A full fist is about 1.4 rad of
## total metacarpophalangeal rotation; this is the share the knuckle contributes.
const CURL_MAX := 1.35

## Cached profile: building a SkeletonProfileHumanoid per character is pointless
## and the object is RefCounted, so one shared instance is safe.
static var _profile: SkeletonProfileHumanoid


static func profile() -> SkeletonProfileHumanoid:
	if _profile == null:
		_profile = SkeletonProfileHumanoid.new()
	return _profile


## Standard slot -> the local bone name this particular skeleton uses.
## Missing slots are simply absent; callers must treat absence as normal, since
## the 20-bone reconstruction fills only a third of the standard.
##
## Exact names are tried before folded ones, so a skeleton that carries both
## `LeftArm` and `mixamorig:LeftArm` keeps the one the alias table names first.
static func resolve(skel: Skeleton3D) -> Dictionary:
	var exact := {}
	var folded := {}
	for i in skel.get_bone_count():
		var nm := String(skel.get_bone_name(i))
		exact[nm] = nm
		var f := norm(nm)
		if not folded.has(f):
			folded[f] = nm
	var out := {}
	for slot in ALIASES.keys():
		for cand in ALIASES[slot]:
			if exact.has(cand):
				out[slot] = cand
				break
			var fc := norm(String(cand))
			if folded.has(fc):
				out[slot] = folded[fc]
				break
		# The standard's OWN spelling, last. This is not a duplicate of the table
		# above: no alias list contains "LeftUpperArm", and a rig authored against
		# the Godot standard names its bones exactly that. Measured — a library
		# stored as `%GeneralSkeleton:LeftUpperArm` tracks scored 14/56 until this
		# fallback existed, and 53/56 after, on a skeleton that was already correct.
		# Last, so a rig carrying both `upperarm_l` and `LeftUpperArm` keeps the
		# project spelling the animation code was written against.
		if out.has(slot):
			continue
		var fs := norm(String(slot))
		if folded.has(fs):
			out[slot] = folded[fs]
	return out


## Project name -> this skeleton's actual bone name, for every slot the
## animation code drives. This is the table that lets rig.gd keep saying
## "hand_l" while the model says "mixamorig:RightHand": the slot is the pivot,
## so the code never has to be edited per character.
static func project_map(skel: Skeleton3D) -> Dictionary:
	var res := resolve(skel)
	var out := {}
	for slot in CANON.keys():
		if res.has(slot):
			out[CANON[slot]] = String(res[slot])
	var tips := resolve_tips(skel)
	for proj in TIP_ALIASES.keys():
		var tip := String(tips.get(proj, ""))
		if tip != "":
			out[proj] = tip
	return out


## A BoneMap ready to hand to RetargetModifier3D. Returning null is a valid
## answer for a rig with no humanoid skeleton at all.
static func bone_map(skel: Skeleton3D) -> BoneMap:
	var res := resolve(skel)
	if res.is_empty():
		return null
	var map := BoneMap.new()
	map.profile = profile()
	for slot in res.keys():
		map.set_skeleton_bone_name(String(slot), String(res[slot]))
	return map


## How well a skeleton fills the standard, for logging and for deciding whether
## a rig is worth retargeting.
static func coverage(skel: Skeleton3D) -> String:
	var res := resolve(skel)
	return "%d/%d" % [res.size(), profile().bone_size]


# ---------------------------------------------------------------------------
#  Fingers
# ---------------------------------------------------------------------------
# The hands were paddles in every frame before this: the rigs carry three bones
# per digit and nothing ever rotated them, so a hero gripping a shotgun had a
# flat hand cm in front of the fore-end instead of wrapped around it.
#
# Fingers are written as LOCAL pose rotations rather than the global-pose
# overrides the body uses, for a reason that matters: a global override is an
# absolute transform, so a finger written that way would stay behind when the
# hand is moved by the arm IK. Local rotations compose with whatever the parent
# does, which is exactly what a finger needs to do.

## Build the curl plan for one skeleton: per-side chains of bone indices, each
## joint carrying its own BONE-LOCAL rotation axis with the sign already folded
## in. Returns {} for a rig with no finger bones (Mike).
##
## Two mistakes were made and measured here before this version:
##
## 1. The axis was derived as `digit_direction x palm_normal`, where the normal
##    came from `index_direction x little_direction`. Those two directions are
##    nearly PARALLEL on a relaxed hand — all four fingers point the same way —
##    so the cross product collapses to a near-noise vector (measured normal
##    (0.808, 0.585, 0.073) on Hopper, 47% of its length vertical, which is not a
##    palm normal at all). Rotating about that moved the fingertips along the
##    palm instead of into it.
## 2. A pose rotation is expressed in BONE space, but the sign test ran in
##    skeleton space, so the axis that was validated and the axis that was
##    applied were different vectors.
##
## The correct axis is physical and trivial: a finger curls about the hand's own
## LATERAL axis — the line across the knuckles, from the index knuckle to the
## little knuckle. That one vector is well defined even when every finger is
## parallel, and it is the same axis for all four digits. Each joint's copy of it
## is converted into that bone's local space, and the sign is decided by
## simulation, per joint, so a mirrored left hand curls toward its palm and not
## out through the back of the hand.
static func curl_plan(skel: Skeleton3D) -> Dictionary:
	var res := resolve(skel)
	if not res.has("LeftHand") and not res.has("RightHand"):
		return {}
	var out := {}
	for side in ["l", "r"]:
		var cap := "Left" if side == "l" else "Right"
		var hand: String = String(res.get(cap + "Hand", ""))
		if hand == "":
			continue
		var hand_i := skel.find_bone(hand)
		if hand_i < 0:
			continue
		# The knuckle line. Any two different digits give it; index and little are
		# the furthest apart, so they give the most stable direction.
		var lateral := _knuckle_axis(skel, res, cap)
		if lateral == Vector3.ZERO:
			continue
		# Which way a positive rotation about that axis actually folds the hand is
		# a property of the rig's handedness. Decide it once, from the rest pose,
		# by asking which sign brings the fingertips toward the palm.
		var sign := _palm_sign(skel, res, cap, lateral)

		var chains: Array = []
		# Four digits: proximal, intermediate, distal. The thumb is its own chain
		# because its first joint is the metacarpal that swings it across the palm.
		for d in DIGITS:
			var c := _make_chain(skel, res, cap, d,
				["Proximal", "Intermediate", "Distal"], CURL_SHARE, lateral, sign)
			if not c.is_empty():
				chains.append(c)
		var thumb := _make_chain(skel, res, cap, "Thumb",
			["Metacarpal", "Proximal", "Distal"], THUMB_SHARE, lateral, sign)
		if not thumb.is_empty():
			chains.append(thumb)
		if chains.is_empty():
			continue
		out[side] = {"hand": hand_i, "lateral": lateral, "sign": sign, "chains": chains}
	return out


## The hand's lateral axis, in skeleton space: from the index knuckle to the
## little knuckle. This is the axis every finger rotates about when it curls.
static func _knuckle_axis(skel: Skeleton3D, res: Dictionary, cap: String) -> Vector3:
	var a := _joint_at(skel, res, cap + "IndexProximal")
	var b := _joint_at(skel, res, cap + "LittleProximal")
	if a == Vector3.INF or b == Vector3.INF:
		a = _joint_at(skel, res, cap + "MiddleProximal")
		if a == Vector3.INF:
			return Vector3.ZERO
		b = _joint_at(skel, res, cap + "RingProximal")
	if b == Vector3.INF:
		return Vector3.ZERO
	var d := b - a
	return d.normalized() if d.length() > 1e-4 else Vector3.ZERO


static func _joint_at(skel: Skeleton3D, res: Dictionary, slot: String) -> Vector3:
	var nm := String(res.get(slot, ""))
	if nm == "":
		return Vector3.INF
	var i := skel.find_bone(nm)
	if i < 0:
		return Vector3.INF
	return skel.get_bone_global_rest(i).origin


## +1 or -1: which rotation about `lateral` folds the fingers toward the palm.
##
## THE THUMB DECIDES IT, and nothing else can. The previous test asked which sign
## puts the fingertip closest to the WRIST, and that question has no answer: a
## finger curls in the plane spanned by {finger direction, palm normal}, while the
## wrist lies on the finger direction's own line, so both candidate tips are
## EXACTLY equidistant from it. Measured on hopper: 0.600316 m for +1 and
## 0.600316 m for -1, to six digits. The sign then fell out of float noise, and
## on the three scans it came out backwards — the fingertips curled out through
## the BACK of the hand, which is the claw in every render.
##
## The palm normal has to be built from the one part of the hand that is not
## symmetric: the thumb. It arches across the palm on the palm side, so
##     palm_n = sign(dot(thumb_joint - middle_knuckle, hand_plane_normal)) * hand_plane_normal
## where hand_plane_normal = lateral x finger_direction. Measured, that dot is
## +0.29 (left) and -0.26 (right) on hopper, +0.46/-0.45 on eleven and
## +0.36/-0.29 on carla: a real, consistent arch, not noise.
static func _palm_sign(skel: Skeleton3D, res: Dictionary, cap: String,
		lateral: Vector3) -> float:
	var mid := _joint_at(skel, res, cap + "MiddleProximal")
	if mid == Vector3.INF:
		return 1.0
	var thumb := _joint_at(skel, res, cap + "ThumbProximal")
	if thumb == Vector3.INF:
		thumb = _joint_at(skel, res, cap + "ThumbMetacarpal")
	if thumb == Vector3.INF:
		return 1.0
	var finger := Vector3.ZERO
	var tip := _joint_at(skel, res, cap + "MiddleDistal")
	if tip == Vector3.INF:
		tip = _joint_at(skel, res, cap + "MiddleIntermediate")
	if tip != Vector3.INF:
		finger = tip - mid
	if finger.length() < 1e-4:
		finger = _joint_at(skel, res, cap + "MiddleProximal") - mid
	if finger.length() < 1e-4:
		return 1.0
	var plane_n := lateral.cross(finger.normalized())
	if plane_n.length() < 1e-4:
		return 1.0
	plane_n = plane_n.normalized()
	var arch := thumb - mid
	var palm_n := plane_n if arch.dot(plane_n) >= 0.0 else -plane_n
	# Which sign actually carries the fingertip toward that side? Simulation
	# answers this per rig, because "positive rotation about lateral" has no
	# rig-independent meaning.
	var best := 1.0
	var best_s := -INF
	for s in [1.0, -1.0]:
		var score := 0.0
		for d in DIGITS:
			var chain := _make_chain(skel, res, cap, d,
				["Proximal", "Intermediate", "Distal"], CURL_SHARE, lateral, s)
			if chain.is_empty():
				continue
			var t := _sim_tip(skel, chain) - _chain_root(skel, chain)
			score += t.dot(palm_n)
		if score > best_s:
			best_s = score
			best = s
	return best


## The proximal joint of a chain — the point the curl pivots around.
static func _chain_root(skel: Skeleton3D, chain: Dictionary) -> Vector3:
	var joints: Array = chain.get("joints", [])
	if joints.is_empty():
		return Vector3.ZERO
	return skel.get_bone_global_rest(int(joints[0])).origin


## Where the fingertip ends up if the chain is curled by its own plan, computed
## on the rest skeleton. Cumulative, because each joint inherits the curl of the
## ones below it.
static func _sim_tip(skel: Skeleton3D, chain: Dictionary) -> Vector3:
	var joints: Array = chain["joints"]
	var axes: Array = chain["axes"]
	var shares: Array = chain["share"]
	var tip := Vector3.ZERO
	for k in joints.size():
		var idx: int = joints[k]
		var at := skel.get_bone_global_rest(idx).origin
		var nxt := _next_in_chain(skel, joints, k)
		var seg := nxt - at
		var acc := 0.0
		for j in range(0, k + 1):
			acc += CURL_MAX * float(shares[j] if j < shares.size() else 0.1)
		# `axes[k]` IS BONE-LOCAL; `seg` IS SKELETON-SPACE. Rotating one about the
		# other mixes frames — the same mistake `_make_chain` avoids one level down
		# when it pushes the shared axis through the rest basis. Keeping it wrong
		# here silently decided the curl SIGN: `_palm_sign` picks whichever sign
		# scores better under this simulation, and on eric l+r, claudia l+r and
		# carla r it scored the wrong one, so those fingers folded out through the
		# BACK of the hand. Push the axis back into skeleton space for the test.
		var axis_w: Vector3 = skel.get_bone_global_rest(idx).basis * (axes[k] as Vector3)
		if acc > 1e-6 and axis_w.length() > 1e-6:
			tip = at + seg.rotated(axis_w.normalized(), acc)
		else:
			tip = nxt
	return tip


## One digit's chain: bone indices, per-joint shares and per-joint BONE-LOCAL
## rotation axes (sign folded in).
static func _make_chain(skel: Skeleton3D, res: Dictionary, cap: String, digit: String,
		parts: Array, share: Array, lateral: Vector3, sign: float) -> Dictionary:
	var joints: Array = []
	for part in parts:
		var nm := String(res.get("%s%s%s" % [cap, digit, part], ""))
		if nm == "":
			continue
		var idx := skel.find_bone(nm)
		if idx >= 0:
			joints.append(idx)
	if joints.size() < 2:
		return {}
	var axes: Array = []
	for idx in joints:
		# A pose rotation is expressed in the bone's own space, so the shared
		# skeleton-space knob axis has to be pushed through the inverse of this
		# bone's rest basis before it can be applied. Every joint gets its own
		# copy because every finger bone has its own rest orientation.
		var rb: Basis = skel.get_bone_global_rest(int(idx)).basis
		var local := (rb.inverse() * lateral)
		if local.length() < 1e-5:
			axes.append(Vector3.ZERO)
			continue
		axes.append(local.normalized() * sign)
	return {"joints": joints, "share": share, "axes": axes}


static func _next_in_chain(skel: Skeleton3D, joints: Array, k: int) -> Vector3:
	var idx: int = joints[k]
	var here := skel.get_bone_global_rest(idx).origin
	# Prefer the next joint in the chain; the last one falls back to its own
	# child in the skeleton (the *_end bones the scans ship).
	if k + 1 < joints.size():
		return skel.get_bone_global_rest(int(joints[k + 1])).origin
	var ci := skel.find_bone(String(skel.get_bone_name(idx)) + "_end")
	if ci < 0:
		for j in skel.get_bone_count():
			if skel.get_bone_parent(j) == idx:
				ci = j
				break
	if ci < 0:
		return here + Vector3(0, 0, 0.02)
	return skel.get_bone_global_rest(ci).origin


## Curl both hands toward a grip. `amount` is 0 (relaxed, fingers as modelled)
## to 1 (closed), either one number for both hands or `{"l": x, "r": y}` —
## the two hands do different jobs on a two-handed weapon, and the left one
## must not clench when it is not holding anything. Restores the rest pose at 0
## by writing identity rotations.
static func set_curl(skel: Skeleton3D, plan: Dictionary, amount: Variant) -> void:
	if plan.is_empty():
		return
	var per_side := amount is Dictionary
	for side in plan.keys():
		var a := clampf(float((amount as Dictionary).get(side, 0.0)) if per_side \
			else float(amount), 0.0, 1.0)
		var p: Dictionary = plan[side]
		for c in p["chains"]:
			var joints: Array = c["joints"]
			var shares: Array = c["share"]
			var axes: Array = c["axes"]
			for k in joints.size():
				var idx: int = joints[k]
				var ang := a * CURL_MAX * float(shares[k] if k < shares.size() else 0.1)
				var axis: Vector3 = axes[k]
				# `set_bone_pose_rotation` REPLACES the bone's local orientation; it is
				# not a delta from the modelled pose. Every finger joint carries a
				# non-identity rest rotation — the thumb's is 94.9 degrees — so writing
				# `Quaternion.IDENTITY` at curl 0 (the normal state for an empty hand)
				# snapped every finger back to the parent's axis: measured 2.4-3.3 cm
				# of thumb-tip displacement and 1.3-1.6 cm per fingertip, on every
				# procedural frame, i.e. the hands were wrong in every scene, not just
				# while holding something. The rest rotation has to be composed back in,
				# exactly as `reset_bone_pose` does it.
				var rest_q: Quaternion = skel.get_bone_rest(idx).basis.get_rotation_quaternion()
				if a < 1e-4 or axis.length() < 1e-5 or absf(ang) < 1e-5:
					skel.set_bone_pose_rotation(idx, rest_q)
					continue
				# `axis` is already in this bone's own space and already carries the
				# palm-ward sign (see curl_plan), so it goes in as-is — but only
				# POST-multiplied onto the rest orientation, so the curl bends the
				# modelled finger instead of overwriting it.
				skel.set_bone_pose_rotation(idx, rest_q * Quaternion(axis.normalized(), ang))
