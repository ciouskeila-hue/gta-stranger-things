extends SceneTree
## Why do the arms over-rotate when the weapon is held?
##
## Two separate facts, both measured here per hero and per side:
##   1. REACH — |shoulder - grip| against the arm's own length. Above 1.0 the
##      two-bone IK cannot solve honestly: it saturates, the elbow locks, and the
##      hand stops short of the point it was told to take hold of.
##   2. ROTATION — each arm bone's posed angle away from its REST angle. A hand at
##      a grip does not need 160 degrees; that number is the solver fighting a
##      target it cannot reach, or aiming the hand down a direction it was never
##      built to point.
##
## Printed together because they are cause and effect: the reach deficit predicts
## the rotation, and if it does not, the rotation has another source.
##
##   & $g --path <proj> -s probe_hold_reach.gd

const IDS := ["mike", "hopper", "eleven", "carla"]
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
	_main.set_physics_process(false)
	var combat = _main.get("combat")
	for id in IDS:
		if String(_main.player.rig.rig_id) != id:
			_main.call("_swap_hero", id)
			for i in 10:
				await process_frame
		var rig: Node3D = _main.player.rig
		for i in 80:
			_main.call("_process", DT)
			await process_frame
		_report(id, rig, combat)
	quit()


func _report(id: String, rig: Node3D, combat) -> void:
	var sk: Skeleton3D = rig.get("skel") as Skeleton3D
	var geo: Dictionary = rig.get("arm_geo")
	var hr: Vector3 = rig.get("hold_r")
	var hl: Vector3 = rig.get("hold_l")
	var s: float = float(rig.get("height")) / 1.80
	print("=== %s  hold_r=%s hold_l=%s" % [id, _v(hr), _v(hl)])
	for side in ["l", "r"]:
		var g: Dictionary = geo.get(side, {})
		if g.is_empty():
			continue
		var root: Vector3 = g["root"]
		var ln: float = float(g["len"])
		var ua := float(g["ua"])
		var la := float(g["la"])
		var grip: Vector3 = hr if side == "r" else hl
		if grip == Vector3.ZERO:
			# A long gun/both-hands carry only publishes a LEFT fore point when the
			# left hand can actually reach the fore-end. ZERO means "keep it down",
			# so there is no reach to score on that side.
			print("  %s: no grip published (hand stays down); arm len %.3f" % [side, ln])
			_rot(sk, side)
			continue
		var d := (grip - root).length()
		print("  %s: shoulder->grip %.3f m, arm %.3f m (ua %.3f + la %.3f) => %.0f%% of reach%s" % [
			side, d, ln, ua, la, 100.0 * d / maxf(ln, 0.001),
			"  OVER-REACHED" if d > ln else ""])
		_rot(sk, side)
	# what the target would have to be for the elbow to bend properly
	print("  hold_blend=%.2f" % float(rig.get("_hold_blend")))


## Posed-vs-rest rotation per arm bone, in degrees.
func _rot(sk: Skeleton3D, side: String) -> void:
	var line := "    "
	for bn in ["shoulder_", "upperarm_", "lowerarm_", "hand_"]:
		var nm := String(bn) + side
		var i := sk.find_bone(nm)
		if i < 0:
			continue
		var rest := sk.get_bone_global_rest(i).basis
		var now := sk.get_bone_global_pose(i).basis
		var q := (now * rest.inverse()).get_rotation_quaternion()
		var ang := rad_to_deg(q.get_angle())
		line += "%s %.1f deg   " % [nm, ang]
	print(line)


func _v(p: Vector3) -> String:
	return "(%.3f %.3f %.3f)" % [p.x, p.y, p.z]