extends SceneTree
## Does `_solve_jaw` rotate the jaw when the mouth is supposed to be CLOSED?
##
## `_update_jaw` sets `_jaw_target = 0` whenever the character is not speaking, so
## at rest `_jaw` is 0. If the jaw bone still reads 106 degrees away from rest in
## that state, the solver is producing a rotation from nothing and the fault is
## inside `_solve_jaw`, not in the driver.
##
## Printed: `along["jaw"]` (the closed direction the solver is built on), the rest
## global basis of the bone, `_jaw`, and the resulting posed-vs-rest angle before
## and after one forced close.
##
##   & $g --path <proj> -s probe_jaw_zero.gd

const IDS := ["hopper", "carla", "eleven", "mike"]
const DT := 1.0 / 60.0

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
	_main.set_process(false)
	var combat = _main.get("combat")
	if combat != null:
		combat.set("weapon", null)
	for id in IDS:
		if String(_main.player.rig.rig_id) != id:
			_main.call("_swap_hero", id)
			for i in 10:
				await process_frame
		var rig: Node3D = _main.player.rig
		rig.call("stop_mocap")
		for i in 60:
			rig.call("animate", DT, 0.0, false, "")
			await process_frame
		_inspect(id, rig)
	quit()


func _inspect(id: String, rig: Node3D) -> void:
	var sk: Skeleton3D = rig.get("skel") as Skeleton3D
	var idx := sk.find_bone(String(rig.call("_bn", "jaw")))
	var along: Dictionary = rig.get("along")
	var origin: Dictionary = rig.get("origin")
	print("=== %s  jaw bone=%d  _jaw=%.4f  _jaw_target=%.4f" % [
		id, idx, float(rig.get("_jaw")), float(rig.get("_jaw_target"))])
	if idx < 0:
		print("  no jaw bone")
		return
	print("  along[jaw]=%s  origin[jaw]=%s" % [
		_str(along.get("jaw", Vector3.ZERO)), _str(origin.get("jaw", Vector3.ZERO))])
	var rest := sk.get_bone_global_rest(idx).basis
	print("  rest basis x=%s y=%s z=%s" % [
		_str(rest.x), _str(rest.y), _str(rest.z)])
	_angle(sk, idx, "as animated")
	# Force a completely closed mouth and re-solve.
	rig.call("hold_jaw", 0.0)
	_angle(sk, idx, "after hold_jaw(0)")
	# And a fully open one, to see the axis of the motion.
	rig.call("hold_jaw", 1.0)
	_angle(sk, idx, "after hold_jaw(1)")
	# What the local pose rotation actually is at each amount.
	for amt in [0.0, 0.5, 1.0]:
		rig.call("hold_jaw", amt)
		var q := sk.get_bone_pose_rotation(idx)
		print("  hold_jaw(%.1f): local quat axis=%s angle=%.2f deg" % [
			amt, _str(q.get_axis()), rad_to_deg(q.get_angle())])


func _angle(sk: Skeleton3D, idx: int, label: String) -> void:
	var rest := sk.get_bone_global_rest(idx).basis
	var now := sk.get_bone_global_pose(idx).basis
	var q := (now * rest.inverse()).get_rotation_quaternion()
	print("  %-16s global %.2f deg" % [label, rad_to_deg(q.get_angle())])


func _str(v: Vector3) -> String:
	return "(%.4f %.4f %.4f)" % [v.x, v.y, v.z]