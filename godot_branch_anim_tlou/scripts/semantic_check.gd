extends SceneTree
## Applies one semantic term at a time through rig.gd and prints the world
## position of the limb's far end. Any term whose displacement is wildly larger
## than the bone chain can actually reach means the mapping is wrong, not that
## the amplitude is.
##
## Reference distances on the crowd rig: shoulder->hand is 0.62 m, hip->foot
## 1.50 m, so a "small gesture" must move the hand by centimetres and a leg
## swing must move the foot by tens of centimetres at most.

const RigScript := preload("res://scripts/rig.gd")


func _initialize() -> void:
	var rig: Node3D = RigScript.new()
	get_root().add_child(rig)
	if not rig.build("hopper"):
		print("build failed")
		quit()
		return
	var sk: Skeleton3D = rig.skel
	await process_frame
	sk.force_update_all_bone_transforms()

	var hand_l: Vector3 = sk.global_transform * sk.get_bone_global_pose(rig.bone["hand_l"]).origin
	var hand_r: Vector3 = sk.global_transform * sk.get_bone_global_pose(rig.bone["hand_r"]).origin
	var foot_l: Vector3 = sk.global_transform * sk.get_bone_global_pose(rig.bone["foot_l"]).origin
	var foot_r: Vector3 = sk.global_transform * sk.get_bone_global_pose(rig.bone["foot_r"]).origin
	var head: Vector3 = sk.global_transform * sk.get_bone_global_pose(rig.bone["head"]).origin
	print("rest hand_l=%s hand_r=%s" % [hand_l, hand_r])
	print("rest foot_l=%s foot_r=%s head=%s" % [foot_l, foot_r, head])

	var cases := [
		["arm_raise_l", func(): rig.arm_raise("l", 1.30), hand_l],
		["arm_swing_l", func(): rig.arm_swing("l", 0.60), hand_l],
		["elbow_l", func(): rig.elbow("l", 1.20), hand_l],
		["arm_raise_r", func(): rig.arm_raise("r", 1.30), hand_r],
		["leg_swing_l", func(): rig.leg_swing("l", 0.55), foot_l],
		["knee_l", func(): rig.knee("l", 0.85), foot_l],
		["lean_fwd", func(): rig.lean(0.15, 0.0), head],
		["jaw", func(): rig.set_rot("jaw", 0.10, 0, 0), head],
	]
	for c in cases:
		sk.reset_bone_poses()
		sk.force_update_all_bone_transforms()
		(c[1] as Callable).call()
		sk.force_update_all_bone_transforms()
		var now: Vector3 = sk.global_transform * sk.get_bone_global_pose(
			rig.bone["hand_l" if String(c[0]).ends_with("_l") and String(c[0]).begins_with("arm") else
				("hand_r" if String(c[0]).ends_with("_r") and String(c[0]).begins_with("arm") else
				("foot_l" if String(c[0]).begins_with("leg_swing") or String(c[0]).begins_with("knee") else "head"))]).origin
		var d: Vector3 = now - (c[2] as Vector3)
		print("  %-14s d=(%+.3f %+.3f %+.3f)  |d|=%.3f" % [c[0], d.x, d.y, d.z, d.length()])
	quit()