extends SceneTree
## Build a BoneMap for each character against SkeletonProfileHumanoid and report
## which standard slots can be filled from the rig's actual bone names. This is
## the "unified skeleton system" the engine ships free: one fixed humanoid slot
## list, one mapping per model, and retargeting between them.

const RIGS := {
	"mike": "res://assets/people/mike_fixed.glb",
	"hopper": "res://assets/people/eric.glb",
	"eleven": "res://assets/people/claudia.glb",
	"carla": "res://assets/people/carla.glb",
}

## The project's own bone names are Blender-ish (spine_01, upperarm_l), not
## humanoid-standard (Spine, LeftUpperArm). This table is the translation, and it
## is explicit rather than a fuzzy match because a wrong thumb mapping is worse
## than an empty one: retargeting a finger slot to a forearm silently twists the
## whole hand.
const ALIASES := {
	"root": "Root", "hip": "Hips", "spine_01": "Spine", "spine_02": "Chest",
	"spine_03": "UpperChest", "neck": "Neck", "head": "Head", "jaw": "Jaw",
	"shoulder_l": "LeftShoulder", "upperarm_l": "LeftUpperArm",
	"lowerarm_l": "LeftLowerArm", "hand_l": "LeftHand",
	"shoulder_r": "RightShoulder", "upperarm_r": "RightUpperArm",
	"lowerarm_r": "RightLowerArm", "hand_r": "RightHand",
	"upperleg_l": "LeftUpperLeg", "lowerleg_l": "LeftLowerLeg",
	"foot_l": "LeftFoot", "upperleg_r": "RightUpperLeg",
	"lowerleg_r": "RightLowerLeg", "foot_r": "RightFoot",
	"eye_l": "LeftEye", "eye_r": "RightEye",
	"ball_l": "LeftToes", "ball_r": "RightToes",
	# Fingers. The rigs number them 01..03 per digit; the standard names three
	# joints per digit. Mapping them matters beyond count: a hand that closes on a
	# grip without finger bones is a paddle.
	"thumb_01_l": "LeftThumbMetacarpal", "thumb_02_l": "LeftThumbProximal",
	"thumb_03_l": "LeftThumbDistal",
	"index_01_l": "LeftIndexProximal", "index_02_l": "LeftIndexIntermediate",
	"index_03_l": "LeftIndexDistal",
	"middle_01_l": "LeftMiddleProximal", "middle_02_l": "LeftMiddleIntermediate",
	"middle_03_l": "LeftMiddleDistal",
	"ring_01_l": "LeftRingProximal", "ring_02_l": "LeftRingIntermediate",
	"ring_03_l": "LeftRingDistal",
	"pinky_01_l": "LeftLittleProximal", "pinky_02_l": "LeftLittleIntermediate",
	"pinky_03_l": "LeftLittleDistal",
	"thumb_01_r": "RightThumbMetacarpal", "thumb_02_r": "RightThumbProximal",
	"thumb_03_r": "RightThumbDistal",
	"index_01_r": "RightIndexProximal", "index_02_r": "RightIndexIntermediate",
	"index_03_r": "RightIndexDistal",
	"middle_01_r": "RightMiddleProximal", "middle_02_r": "RightMiddleIntermediate",
	"middle_03_r": "RightMiddleDistal",
	"ring_01_r": "RightRingProximal", "ring_02_r": "RightRingIntermediate",
	"ring_03_r": "RightRingDistal",
	"pinky_01_r": "RightLittleProximal", "pinky_02_r": "RightLittleIntermediate",
	"pinky_03_r": "RightLittleDistal",
}


func _initialize() -> void:
	var prof := SkeletonProfileHumanoid.new()
	print("profile bones=%d" % prof.bone_size)
	for id in RIGS.keys():
		var path: String = RIGS[id]
		if not ResourceLoader.exists(path):
			print("%s: MISSING %s" % [id, path])
			continue
		var art := (load(path) as PackedScene).instantiate() as Node3D
		get_root().add_child(art)
		var skel := _find_skel(art)
		if skel == null:
			print("%s: NO SKELETON" % id)
			art.queue_free()
			continue
		var have: Array[String] = []
		for i in skel.get_bone_count():
			have.append(String(skel.get_bone_name(i)))
		print("%s bones=%d  names=%s" % [id, skel.get_bone_count(), ", ".join(have)])

		var map := BoneMap.new()
		map.profile = prof
		var filled := 0
		for slot_i in prof.bone_size:
			var slot := String(prof.get_bone_name(slot_i))
			for bn in have:
				if String(ALIASES.get(bn, "")) == slot:
					map.set_skeleton_bone_name(slot, bn)
					filled += 1
					break
		var empty: Array[String] = []
		for slot_i in prof.bone_size:
			var slot := String(prof.get_bone_name(slot_i))
			if String(map.get_skeleton_bone_name(slot)) == "":
				empty.append(slot)
		print("   mapped=%d/%d" % [filled, prof.bone_size])
		print("   unmapped(%d): %s" % [empty.size(), ", ".join(empty)])
		art.queue_free()
	quit()


func _find_skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n as Skeleton3D
	for c in n.get_children():
		var r := _find_skel(c)
		if r:
			return r
	return null