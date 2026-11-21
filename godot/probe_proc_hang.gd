extends SceneTree
## Is the idle arm drift actually reaching the skeleton?
##
## Prints, once a second: the hang target the synth solved for, the wrist the
## solver ended up at, and the gap between them. If the target moves and the
## wrist does not, the drift is being computed and then discarded somewhere
## between the target and `_place_arm` — which is a very different bug from the
## drift having the wrong amplitude.

const RigClass = preload("res://scripts/rig.gd")

const DT := 1.0 / 60.0

var _done := false
var _rows: Array = []

func _process(_d: float) -> bool:
	if _done:
		return true
	_done = true
	_run()
	return true

func _run() -> void:
	var rig = RigClass.new()
	rig.build("mike")
	root.add_child(rig)
	var sk: Skeleton3D = rig.skel
	var hd := sk.find_bone(rig.model_bone("hand_l"))
	var ua := sk.find_bone(rig.model_bone("upperarm_l"))
	print("hand_l index ", hd, " name ", sk.get_bone_name(hd))
	print("upperarm_l index ", ua, " name ", sk.get_bone_name(ua))
	print("rest wrist y ", snappedf(sk.get_bone_global_rest(hd).origin.y, 0.0001),
		"  rest shoulder y ", snappedf(sk.get_bone_global_rest(ua).origin.y, 0.0001))
	print("arm_geo l = ", rig.arm_geo.get("l", {}))
	print("stand_x = ", rig._stand_x)
	print("\n%6s %8s %9s %9s %9s %9s %9s" % [
		"t", "arm_blend", "tgt.x", "tgt.y", "tgt.z", "wrist.y", "wrist.z"])
	var prev := Vector3.ZERO
	var prev1s := Vector3.ZERO
	var moved_1s := 0.0
	var max_1s := 0.0
	var n := int(24.0 / DT)
	for i in n:
		rig.animate(DT, 0.0, false, "idle")
		sk.force_update_all_bone_transforms()
		var w: Vector3 = sk.get_bone_global_pose(hd).origin
		var tgt: Vector3 = (rig._last_hang.get("l", Vector3.ZERO) as Vector3)
		if i % 60 == 0:
			print("%6.2f %8.2f %9.4f %9.4f %9.4f %9.4f %9.4f" % [
				rig._t, rig._arm_blend, tgt.x, tgt.y, tgt.z, w.y, w.z])
		if i > 0 and i % 60 == 0:
			moved_1s = w.distance_to(prev1s)
			max_1s = maxf(max_1s, moved_1s)
			prev1s = w
		prev = w
	print("\nwrist travel over any 1 s window: max %.4f m" % max_1s)
	quit(0)