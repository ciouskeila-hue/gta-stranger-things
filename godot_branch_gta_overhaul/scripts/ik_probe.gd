extends SceneTree
## Prints hand/foot/head world positions after one animate() call, so the pose
## can be compared against the rest skeleton numerically. "Hanging arms" means
## hand.y ~= shoulder.y - (upperarm + lowerarm); anything else is a bug.

const RigScript := preload("res://scripts/rig.gd")


func _initialize() -> void:
	var log_f := FileAccess.open(ProjectSettings.globalize_path("res://ik.log"), FileAccess.WRITE)
	var rig: Node3D = RigScript.new()
	get_root().add_child(rig)
	if not rig.build("hopper"):
		log_f.store_line("build failed")
		log_f.flush()
		quit()
		return
	var sk: Skeleton3D = rig.skel
	await process_frame

	var names := ["shoulder_l", "upperarm_l", "lowerarm_l", "hand_l",
		"shoulder_r", "upperarm_r", "lowerarm_r", "hand_r",
		"hip", "upperleg_l", "lowerleg_l", "foot_l",
		"head", "jaw"]
	log_f.store_line("REST (skeleton space):")
	for n in names:
		var i := sk.find_bone(n)
		if i >= 0:
			log_f.store_line("  %-12s %s" % [n, sk.get_bone_global_rest(i).origin])
	log_f.store_line("lengths: upperarm=%.3f lowerarm=%.3f thigh=%.3f shin=%.3f" % [
		rig._bone_len("upperarm_l"), rig._bone_len("lowerarm_l"),
		rig._bone_len("upperleg_l"), rig._bone_len("lowerleg_l")])

	rig.animate(0.016, 0.0, false, "")
	sk.force_update_all_bone_transforms()
	log_f.store_line("\nAFTER idle animate:")
	for n in names:
		var i := sk.find_bone(n)
		if i >= 0:
			var p := sk.get_bone_global_pose(i).origin
			log_f.store_line("  %-12s %s" % [n, p])

	rig.animate(0.016, 5.2, false, "")
	sk.force_update_all_bone_transforms()
	log_f.store_line("\nAFTER walk animate:")
	for n in ["upperleg_l", "lowerleg_l", "foot_l", "upperarm_l", "hand_l"]:
		var i := sk.find_bone(n)
		if i >= 0:
			log_f.store_line("  %-12s %s" % [n, sk.get_bone_global_pose(i).origin])
	log_f.flush()
	quit()