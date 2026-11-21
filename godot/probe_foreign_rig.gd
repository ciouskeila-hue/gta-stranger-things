extends SceneTree
## Does a rig with FOREIGN bone names actually animate?
##
## This is the test the unified-skeleton work exists for. Take the shipped
## hopper model, rename its bones into Mixamo's scheme, and build a Rig from it.
## Before the humanoid mapping went through `Humanoid.project_map`, this rig
## built without a single error and then animated NOTHING — `hand_l` did not
## exist, `_aim` returned early, and the character stood in its rest pose.
##
## The colon prefix cannot be tested through the engine: Skeleton3D refuses to
## store a bone name containing ':'. That is a Godot constraint, not a limitation
## of the mapping — `Humanoid.norm` strips it, and that half is checked as pure
## string work at the bottom of this probe.

const MIXAMO := {
	"thumb_01_l": "LeftHandThumb1", "thumb_02_l": "LeftHandThumb2",
	"thumb_03_l": "LeftHandThumb3",
	"index_01_l": "LeftHandIndex1", "index_02_l": "LeftHandIndex2",
	"index_03_l": "LeftHandIndex3",
	"middle_01_l": "LeftHandMiddle1", "middle_02_l": "LeftHandMiddle2",
	"middle_03_l": "LeftHandMiddle3",
	"ring_01_l": "LeftHandRing1", "ring_02_l": "LeftHandRing2",
	"ring_03_l": "LeftHandRing3",
	"pinky_01_l": "LeftHandPinky1", "pinky_02_l": "LeftHandPinky2",
	"pinky_03_l": "LeftHandPinky3",
	"thumb_01_r": "RightHandThumb1", "thumb_02_r": "RightHandThumb2",
	"thumb_03_r": "RightHandThumb3",
	"index_01_r": "RightHandIndex1", "index_02_r": "RightHandIndex2",
	"index_03_r": "RightHandIndex3",
	"middle_01_r": "RightHandMiddle1", "middle_02_r": "RightHandMiddle2",
	"middle_03_r": "RightHandMiddle3",
	"ring_01_r": "RightHandRing1", "ring_02_r": "RightHandRing2",
	"ring_03_r": "RightHandRing3",
	"pinky_01_r": "RightHandPinky1", "pinky_02_r": "RightHandPinky2",
	"pinky_03_r": "RightHandPinky3",
	"hip": "Hips",
	"spine_01": "Spine",
	"spine_02": "Spine1",
	"spine_03": "Spine2",
	"neck": "Neck",
	"head": "Head",
	"head_end": "HeadTop_End",
	"jaw": "Jaw",
	"jaw_end": "Jaw_End",
	"shoulder_l": "LeftShoulder",
	"upperarm_l": "LeftArm",
	"lowerarm_l": "LeftForeArm",
	"hand_l": "LeftHand",
	"shoulder_r": "RightShoulder",
	"upperarm_r": "RightArm",
	"lowerarm_r": "RightForeArm",
	"hand_r": "RightHand",
	"upperleg_l": "LeftUpLeg",
	"lowerleg_l": "LeftLeg",
	"foot_l": "LeftFoot",
	"ball_l": "LeftToeBase",
	"upperleg_r": "RightUpLeg",
	"lowerleg_r": "RightLeg",
	"foot_r": "RightFoot",
	"ball_r": "RightToeBase",
	"root": "Armature",
}


func _find_skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n as Skeleton3D
	for c in n.get_children():
		var r := _find_skel(c)
		if r != null:
			return r
	return null


## Skin binds are looked up by bone NAME at bind time, so renaming the skeleton
## without renaming them leaves every bind dangling ("Skin bind #0 contains named
## bind 'root' but Skeleton3D has no bone by that name"). A real foreign export
## arrives consistent; this probe has to keep it consistent by hand.
func _rename_binds(n: Node) -> void:
	if n is MeshInstance3D and (n as MeshInstance3D).skin != null:
		var mi := n as MeshInstance3D
		var skin: Skin = mi.skin.duplicate()
		for b in skin.get_bind_count():
			var bn := String(skin.get_bind_name(b))
			if bn == "":
				continue
			skin.set_bind_name(b, String(MIXAMO.get(bn, "x_" + bn)))
		mi.skin = skin
	for c in n.get_children():
		_rename_binds(c)


func _initialize() -> void:
	var src: PackedScene = load("res://assets/people/eric.glb")
	var root: Node = src.instantiate()
	var sk := _find_skel(root)
	if sk == null:
		print("FAIL: no skeleton")
		quit(1)
		return
	var used := {}
	for i in sk.get_bone_count():
		var old := String(sk.get_bone_name(i))
		var neu := String(MIXAMO.get(old, "x_" + old))
		while used.has(neu):
			neu += "_"
		used[neu] = true
		sk.set_bone_name(i, neu)
	_rename_binds(root)
	print("renamed %d bones; bone0='%s' bone25='%s'" % [
		sk.get_bone_count(), String(sk.get_bone_name(0)), String(sk.get_bone_name(25))])

	var packed := PackedScene.new()
	var perr := packed.pack(root)
	root.free()
	if perr != OK:
		print("FAIL: could not pack the renamed rig")
		quit(1)
		return

	var rig := Rig.new()
	get_root().add_child(rig)
	var ok := rig.build("foreign", packed)
	print("build ok=%s height=%.3f bones=%d" % [
		str(ok), rig.height, 0 if rig.skel == null else rig.skel.get_bone_count()])
	if not ok or rig.skel == null:
		print("FOREIGN RIG RESULT: FAIL (build)")
		quit(1)
		return

	var want := {
		"hip": "Hips", "hand_l": "LeftHand",
		"lowerarm_r": "RightForeArm", "ball_l": "LeftToeBase",
		"head_end": "HeadTop_End",
	}
	var map_ok := true
	for k in want.keys():
		var got := rig.model_bone(String(k))
		var good := got == String(want[k])
		if not good:
			map_ok = false
		print("  %-11s -> %-26s %s" % [k, got, "ok" if good else "WRONG"])
	print("name mapping: %s" % ("PASS" if map_ok else "FAIL"))

	# The real question: do the joints MOVE?
	var sl := rig.skel
	var hw := rig.bone_index("hand_r")
	var fw := rig.bone_index("foot_l")
	var hd := rig.bone_index("head")
	var rest_hw: Vector3 = sl.get_bone_global_rest(hw).origin
	var rest_fw: Vector3 = sl.get_bone_global_rest(fw).origin
	rig.animate(1.0, 0.0, false)
	var idle_hw: Vector3 = sl.get_bone_global_pose(hw).origin
	rig.play_gesture("explain")
	for i in 40:
		rig.animate(1.0, 0.0, true)
	var moved_hw: Vector3 = sl.get_bone_global_pose(hw).origin
	for i in 40:
		rig.animate(1.0, 3.0, false)
	var moved_fw: Vector3 = sl.get_bone_global_pose(fw).origin
	var head_ok := hd >= 0
	print("hand  rest->idle %.3f m, idle->gesture %.3f m" % [
		rest_hw.distance_to(idle_hw), idle_hw.distance_to(moved_hw)])
	print("foot  rest->walk %.3f m" % rest_fw.distance_to(moved_fw))
	var animated: bool = idle_hw.distance_to(moved_hw) > 0.03 \
		and rest_fw.distance_to(moved_fw) > 0.03 and head_ok

	# The prefix/per-export quirks are pure string work; Skeleton3D cannot hold a
	# colon, so this is the only way to check them at all.
	var norm_ok := Humanoid.norm("mixamorig:LeftArm") == "leftarm" \
		and Humanoid.norm("mixamorig:LeftArm") == Humanoid.norm("LeftArm") \
		and Humanoid.norm("DEF-upper_arm.L") == "upper_arm_l" \
		and Humanoid.norm("Armature|Hips") == "hips"
	print("name normalisation: %s" % ("PASS" if norm_ok else "FAIL"))

	# Fingers must curl on the renamed hand: 28 finger slots is the whole point of
	# a 56-bone standard, and the curl plan resolves them through the same table.
	# `get_bone_global_pose` returns last-frame cache and there is no force-update
	# in 4.7, so read the POSE the curl plan writes instead — that is what the
	# question is actually about: did the plan resolve this rig's finger bones.
	var fingers_ok: bool = not rig.fingers.is_empty()
	if fingers_ok:
		var chains: Array = (rig.fingers["r"] as Dictionary)["chains"]
		var tips: Array = []
		for c in chains:
			tips.append((c as Dictionary)["joints"][-1])
		Humanoid.set_curl(sl, rig.fingers, {"l": 0.0, "r": 1.0})
		var bent := 0
		var total_ang := 0.0
		for t in tips:
			var q := sl.get_bone_pose_rotation(int(t))
			total_ang += q.get_angle()
			if q.get_angle() > 0.05:
				bent += 1
		print("finger curl: %d/%d digit tips rotated, total %.3f rad" % [
			bent, tips.size(), total_ang])
		fingers_ok = bent == tips.size() and total_ang > 0.3
	print("finger mapping: %s" % ("PASS" if fingers_ok else "FAIL"))

	var good_all: bool = map_ok and animated and norm_ok and fingers_ok
	print("FOREIGN RIG RESULT: %s" % ("PASS" if good_all else "FAIL"))
	quit(0 if good_all else 1)