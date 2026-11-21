extends SceneTree
## Did the hand's global-pose override actually take? Compare what `_aim_hand`
## asked for against what the skeleton reports after the pose settles.

func _initialize() -> void:
	for id in ["hopper", "eleven"]:
		var r := Rig.new()
		get_root().add_child(r)
		r.build(id)
		var w := Weapon.new()
		get_root().add_child(w)
		w.equip("shotgun")
		var rg: Dictionary = r.arm_geo.get("r", {})
		var chest: float = (rg["root"] as Vector3).y
		r.hold_on = true
		r._hold_blend = 1.0
		for i in 24:
			r.animate(1.0 / 60.0, 0.0, false)
			w.place(r, chest, 0.0, r.height / 1.80)
			r.hold_r = w.grip_point
			r.hold_l = w.fore_point
			r.hold_roll = w.aim_dir
		print("=== %s  bore=%s  fore=%s" % [
			id, str(w.aim_dir.snapped(Vector3.ONE * 0.01)),
			str(w.fore_point.snapped(Vector3.ONE * 0.01))])
		for side in ["l", "r"]:
			var hi := r.skel.find_bone("hand_" + side)
			if hi < 0:
				continue
			var hb: Basis = r.skel.get_bone_global_pose(hi).basis
			var hp: Vector3 = r.skel.get_bone_global_pose(hi).origin
			var mi := r.skel.find_bone("middle_01_" + side)
			var fdir := Vector3.ZERO
			if mi >= 0:
				fdir = (r.skel.get_bone_global_pose(mi).origin - hp).normalized()
			print("   %s hand pose X=%s Y=%s Z=%s" % [side,
				str(hb.x.snapped(Vector3.ONE * 0.01)),
				str(hb.y.snapped(Vector3.ONE * 0.01)),
				str(hb.z.snapped(Vector3.ONE * 0.01))])
			print("      wrist=%s  actual fdir(wrist->knuckle)=%s" % [
				str(hp.snapped(Vector3.ONE * 0.01)),
				str(fdir.snapped(Vector3.ONE * 0.01))])
			# Which way is the palm actually pointing? Take the bone-space palm
			# normal measured at rest and map it through the current basis.
			var sgn := 1.0 if side == "l" else -1.0
			var palm := (hb * Vector3(sgn, 0.0, 0.0)).normalized()
			print("      palm faces=%s   dot(bore)=%.2f  dot(inward)=%.2f" % [
				str(palm.snapped(Vector3.ONE * 0.01)),
				palm.dot(w.aim_dir),
				palm.dot(Vector3(-1.0 if side == "l" else 1.0, 0.0, 0.0))])
		r.queue_free()
		w.queue_free()
	quit()