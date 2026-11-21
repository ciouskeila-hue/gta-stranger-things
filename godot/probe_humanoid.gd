extends SceneTree
## Confirm the engine's built-in humanoid retargeting surface exists in this
## build, and list the canonical humanoid bone slots. Godot 4.4+ ships
## SkeletonProfileHumanoid (a fixed 50-ish bone standard), BoneMap (per-model
## mapping to that standard) and RetargetModifier3D (drives one rig from
## another). If these are present, "one skeleton standard for everyone" is
## built in and free — no Mixamo, no Rigify, no paid retargeter.

func _initialize() -> void:
	print("godot=" + Engine.get_version_info()["string"])
	for cls in ["SkeletonProfileHumanoid", "SkeletonProfile", "BoneMap",
			"SkeletonModifier3D", "RetargetModifier3D", "SkeletonIK3D",
			"LookAtModifier3D", "BoneConstraint3D"]:
		print("  %-22s exists=%s" % [cls, ClassDB.class_exists(cls)])

	if ClassDB.class_exists("SkeletonProfileHumanoid"):
		var p: SkeletonProfile = SkeletonProfileHumanoid.new()
		print("humanoid bones=%d" % p.bone_size)
		var names: Array[String] = []
		for i in p.bone_size:
			names.append(p.get_bone_name(i))
		print("bones: " + ", ".join(names))
		# Root and a few key slots, to see the exact spelling.
		for nm in ["Root", "Hips", "Spine", "Chest", "UpperChest", "Neck",
				"Head", "LeftUpperArm", "RightUpperArm", "LeftHand", "RightHand",
				"LeftUpperLeg", "RightUpperLeg", "LeftFoot", "RightFoot"]:
			var idx := p.find_bone(nm)
			print("  %-14s idx=%d parent=%s" % [nm, idx,
				p.get_bone_parent(idx) if idx >= 0 else "-"])
		p.free()
	quit()
