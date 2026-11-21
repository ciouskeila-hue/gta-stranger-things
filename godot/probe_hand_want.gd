extends SceneTree
## The skeleton's global pose is a CACHE updated at the end of the frame, so a
## probe that writes a pose and reads it back inside the same frame may simply
## be reading the previous frame. Before blaming `_aim_hand`, compare the pose
## against the two vectors the rig ITSELF solved with:
##
##   wants  = _hand_dir(side, grip - shoulder, bore)   the direction the solver
##            intended the fingers to take, and _wrist_for() the wrist it placed
##   got    = the hand bone's actual global basis Y
##
## If `wants` already has across=+0.57, the geometry was wrong from the start and
## the pose is faithfully wrong. If `wants` is right and `got` is not, the pose
## application is the problem.

func _initialize() -> void:
	await process_frame
	for id in ["hopper", "eleven"]:
		var r := Rig.new()
		get_root().add_child(r)
		r.build(String(id))
		var w := Weapon.new()
		get_root().add_child(w)
		w.equip("shotgun")
		var chest: float = (r.arm_geo["r"] as Dictionary)["root"].y
		r.hold_on = true
		r._hold_blend = 1.0
		for i in 20:
			r.animate(1.0 / 60.0, 0.0, false)
			w.place(r, chest, 0.0, r.height / 1.80)
			r.hold_r = w.grip_point
			r.hold_l = w.fore_point
			r.hold_roll = w.aim_dir
		r.animate(1.0 / 60.0, 0.0, false)
		var bore: Vector3 = r.hold_roll
		print("=== %s bore=%s" % [id, str(bore.snapped(Vector3.ONE * 0.001))])
		for side in ["l", "r"]:
			var g: Dictionary = r.arm_geo.get(side, {})
			var grip: Vector3 = r.hold_l if side == "l" else r.hold_r
			if grip == Vector3.ZERO or g.is_empty():
				continue
			var sh: Vector3 = g["root"]
			var want_y: Vector3 = r._hand_dir(side, grip - sh, bore)
			var want_wrist: Vector3 = r._wrist_for(side, grip, bore)
			var idx := r.bone_index("hand_" + side)
			var xf: Transform3D = r.skel.get_bone_global_pose(idx)
			var got_y := xf.basis.y.normalized()
			var palm: float = float(g.get("palm", 0.09))
			print("  hand_%s palm_len=%.3f" % [side, palm])
			print("    want wrist=%s  fingers=%s  across=%+.2f" % [
				str(want_wrist.snapped(Vector3.ONE * 0.001)),
				str(want_y.snapped(Vector3.ONE * 0.001)), want_y.dot(bore.normalized())])
			print("    got  wrist=%s  fingers=%s  across=%+.2f" % [
				str(xf.origin.snapped(Vector3.ONE * 0.001)),
				str(got_y.snapped(Vector3.ONE * 0.001)), got_y.dot(bore.normalized())])
			# Palm centre by the same rule the solver used: wrist + fingers*palm.
			print("    palm centre want=%s got=%s  grip=%s  err=%.3f" % [
				str((want_wrist + want_y * palm).snapped(Vector3.ONE * 0.001)),
				str((xf.origin + got_y * palm).snapped(Vector3.ONE * 0.001)),
				str(grip.snapped(Vector3.ONE * 0.001)),
				(xf.origin + got_y * palm).distance_to(grip)])
		w.queue_free()
		r.queue_free()
	quit()