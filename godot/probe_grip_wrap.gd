extends SceneTree
## The renders show the LEFT hand's fingers spread out below the fore-end rather
## than wrapped around it, even though the curl is 0.85 and the palm centre is
## measured exactly on the grip point.
##
## Both of those can be true at once: the palm is ON the bore axis, and the
## fingers droop 55 degrees below the bore (GRIP_DROOP) and then curl further
## down. A hand whose palm sits on the rod and whose fingers close underneath it
## is holding nothing.
##
## So measure the thing that decides it: for every finger tip, the perpendicular
## distance to the bore LINE, and whether the tip ends up on the far side of the
## bore from the palm (wrapped) or on the near side (curled into air).
##
##   tip_dist   ideal ~ the barrel's radius, i.e. the fingers close onto the
##              surface. A tip 15 cm from the axis is a finger closing on nothing.
##   wrapped    positive = tip crossed the bore plane, negative = it never got
##              there.

const GUNS := ["shotgun"]


func _initialize() -> void:
	await process_frame
	for id in ["hopper", "eleven"]:
		for gid in GUNS:
			var r := Rig.new()
			get_root().add_child(r)
			r.build(String(id))
			var w := Weapon.new()
			get_root().add_child(w)
			w.equip(String(gid))
			var chest: float = (r.arm_geo["r"] as Dictionary)["root"].y
			r.hold_on = true
			r._hold_blend = 1.0
			for i in 30:
				r.animate(1.0 / 60.0, 0.0, false)
				w.place(r, chest, 0.0, r.height / 1.80)
				r.hold_r = w.grip_point
				r.hold_l = w.fore_point
				r.hold_roll = w.aim_dir
				# Leave a full frame between pose and read: the global pose cache
				# only refreshes at frame end, and reading it mid-frame measured the
				# previous pose in every earlier probe.
				await process_frame
			var sh: Vector3 = (r.arm_geo["l"] as Dictionary)["root"]
			var grip: Vector3 = r.hold_l
			var bore: Vector3 = r.hold_roll.normalized()
			var shift: Variant = r.get("body_shift")
			var offset := Vector3.ZERO
			if shift is Vector3:
				offset = shift as Vector3
			# Everything the rig solved lives in the shifted frame.
			var axis_o: Vector3 = grip + offset
			print("=== %s / %s  curl_l=%.2f  bore=%s  shift=%s" % [
				id, gid, r._curl_l, str(bore.snapped(Vector3.ONE * 0.001)),
				str(offset.snapped(Vector3.ONE * 0.001))])
			var palm_idx := r.bone_index("hand_l")
			var palm_c: Vector3 = r.skel.get_bone_global_pose(palm_idx).origin
			var palm_n := -r.skel.get_bone_global_pose(palm_idx).basis.x.normalized()
			print("  palm wrist=%s  palm_side=%s" % [
				str(palm_c.snapped(Vector3.ONE * 0.01)),
				("%+.2f" % palm_n.dot(_perp(palm_c - axis_o, bore)))])
			var plan: Dictionary = r.fingers.get("l", {})
			if plan.is_empty():
				print("  no left finger plan")
				w.queue_free()
				r.queue_free()
				continue
			for c in plan["chains"]:
				var joints: Array = c["joints"]
				var last := int(joints[joints.size() - 1])
				var tip: Vector3 = r.skel.get_bone_global_pose(last).origin
				var along: float = (tip - axis_o).dot(bore)
				var perp := _perp(tip - axis_o, bore)
				print("  %-14s tip=%s  d_axis=%.3f m  along=%+.3f  side=%+.2f" % [
					String(r.skel.get_bone_name(last)),
					str(tip.snapped(Vector3.ONE * 0.01)),
					perp.length(), along,
					-perp.normalized().dot(palm_n) if perp.length() > 1e-4 else 0.0])
			w.queue_free()
			r.queue_free()
	quit()


func _perp(v: Vector3, axis: Vector3) -> Vector3:
	return v - axis * v.dot(axis)