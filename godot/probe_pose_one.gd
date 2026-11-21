extends SceneTree
## Where does rig.gd actually PUT each arm bone, and how does that compare with
## the rest pose it is supposed to be a mild deviation from?
##
## probe_bone_drift says mike's `hand_r` ends up 0.375 m and 159.6 deg away from
## rest with no mocap running at all. That number can only come from the numbers
## rig.gd feeds its own IK, so this prints those numbers: the cached arm geometry,
## the hang target, the solved elbow and wrist, and the world pose each bone
## really ended up with.
##
##   & $g --path <proj> -s probe_pose_one.gd

var _main: Node3D


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	_main = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	get_root().add_child(_main)
	for i in 40:
		await process_frame
	_main.call("freeze_quality", 0.5, 2)
	for id in ["mike", "hopper"]:
		if String(_main.player.rig.rig_id) != id:
			_main.call("_swap_hero", id)
			for i in 30:
				await process_frame
		for i in 10:
			await process_frame
		var rig: Node3D = _main.player.rig
		_dump(id, rig)
	quit()


func _dump(id: String, rig: Node3D) -> void:
	var sk: Skeleton3D = rig.get("skel") as Skeleton3D
	var arm_geo: Dictionary = rig.get("arm_geo")
	var origin: Dictionary = rig.get("origin")
	var along: Dictionary = rig.get("along")
	var height := float(rig.get("height"))
	print("=== %s  height=%.3f  rig_scale=%s  hold_blend=%.3f  arm_blend=%.3f" % [
		id, height, str(rig.scale), float(rig.get("_hold_blend")),
		float(rig.get("_arm_blend"))])
	print("  body_shift=%s" % str(rig.get("body_shift")))
	for side in ["l", "r"]:
		var g: Dictionary = arm_geo.get(side, {})
		print("  arm_geo[%s] = %s" % [side, str(g)])
		print("  along upperarm_%s=%s  lowerarm=%s  hand=%s" % [
			side, str(along.get("upperarm_" + String(side))),
			str(along.get("lowerarm_" + String(side))),
			str(along.get("hand_" + String(side)))])
		for n in ["shoulder_" + String(side), "upperarm_" + String(side),
				"lowerarm_" + String(side), "hand_" + String(side)]:
			var idx := sk.find_bone(String(rig.call("model_bone", n)))
			if idx < 0:
				print("    %-12s missing" % n)
				continue
			var pose := sk.get_bone_global_pose(idx)
			var rest := sk.get_bone_global_rest(idx)
			var q := (pose.basis.get_rotation_quaternion()
				* rest.basis.get_rotation_quaternion().inverse())
			if q.w < 0.0:
				q = Quaternion(-q.x, -q.y, -q.z, -q.w)
			var deg := rad_to_deg(2.0 * acos(clampf(q.w, -1.0, 1.0)))
			print("    %-12s pose=(%6.3f,%6.3f,%6.3f) rest=(%6.3f,%6.3f,%6.3f) d=%.3f deg=%.1f overridden=%s" % [
				n, pose.origin.x, pose.origin.y, pose.origin.z,
				rest.origin.x, rest.origin.y, rest.origin.z,
				pose.origin.distance_to(rest.origin), deg,
				str(sk.get_bone_global_pose_override(idx))])