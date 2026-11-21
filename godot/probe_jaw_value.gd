extends SceneTree
## Is the jaw actually closed when nobody is talking?
##
## The head-framed sheet `shots/_zoom/faces4.png` shows a white, tooth-like gap
## between the lips on hopper and carla, an empty expression on eleven, and a
## normal closed mouth on mike. All four run the same `_solve_jaw`, so if the jaw is
## being held open the value will show it. This prints, per rig, over 120 frames of
## silence:
##
##   `_jaw`, `_jaw_target`, `_speaking`, and the jaw bone's local pose rotation
##
## A CLOSED mouth needs `_jaw` at 0 AND the pose rotation at identity. A rotation
## that drifts away from identity while `_jaw` is 0 means the rest direction
## `along["jaw"]` does not agree with the bone's own rest basis, so `delta` is not
## the identity even at zero.
##
##   & $g --path <proj> -s probe_jaw_value.gd

var _ids := ["mike_fixed", "hopper", "carla", "eleven"]


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	var main: Node3D = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	get_root().add_child(main)
	for i in 40:
		await process_frame
	main.call("freeze_quality", 0.5, 2)
	main.set_process(false)
	for id in _ids:
		if String(main.player.rig.rig_id) != id:
			main.call("_swap_hero", id)
			for i in 16:
				await process_frame
		var rig: Node3D = main.player.rig
		var sk: Skeleton3D = rig.get("skel") as Skeleton3D
		rig.call("stop_mocap")
		for i in 90:
			rig.call("animate", 1.0 / 60.0, 0.0, false, "")
		var jb := sk.find_bone("jaw")
		var jpos := sk.find_bone(_bn_or(rig, "jaw"))
		var rot := Quaternion.IDENTITY
		if jb >= 0:
			rot = sk.get_bone_pose_rotation(jb)
		var alldir: Dictionary = rig.get("along") as Dictionary
		var closed_dir: Vector3 = Vector3.ZERO
		if alldir != null:
			closed_dir = alldir.get("jaw", Vector3.ZERO)
		print("  %-11s jaw_bone=%d  _jaw=%.3f  target=%.3f  speaking=%s  pose_rot=(%.3f %.3f %.3f %.3f) angle=%.1f deg  along=%s" % [
			id, jb, float(rig.get("_jaw")), float(rig.get("_jaw_target")),
			str(rig.get("_speaking")),
			rot.x, rot.y, rot.z, rot.w, rad_to_deg(rot.get_angle()),
			str(closed_dir)])
	quit()


func _bn_or(rig: Node, n: String) -> String:
	var f: Variant = rig.call("_bn", n)
	return String(f) if f != null else n