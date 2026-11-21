extends SceneTree
## Measure the two-handed carry instead of eyeballing it.
##
## The render of eleven's LEFT hand showed the palm under the barrel and the
## fingers spread, while `hold_l` was SET and the curl was 0.84. So either the
## wrist solve never lands the palm on the fore-end, or the palm faces away from
## it once it gets there. Those are different bugs (position vs. orientation)
## and the fix differs, so report both:
##
##   pos_err   palm centre to the grip point it was aimed at
##   facing    dot(palm normal, direction from palm to the grip) — +1 means the
##             palm looks at the grip, -1 means the back of the hand does
##   across    dot(finger direction, bore) — a real grip crosses the rod (0), it
##             does not run along it (+/-1)

const GUNS := ["shotgun", "rifle"]


func _initialize() -> void:
	# `_initialize` runs before the tree is live; a GlobalTransform asked for in
	# that frame answers IDENTITY, which parks the gun at the origin and makes
	# every later measurement describe a pose nobody will ever see.
	await process_frame
	for id in ["hopper", "eleven", "carla", "mike"]:
		var r := Rig.new()
		get_root().add_child(r)
		r.build(id)
		for gid in GUNS:
			var w := Weapon.new()
			get_root().add_child(w)
			w.equip(String(gid))
			var rg: Dictionary = r.arm_geo.get("r", {})
			if rg.is_empty():
				print("%s/%s: no arm geometry" % [id, gid])
				w.queue_free()
				continue
			var chest: float = (rg["root"] as Vector3).y
			r.hold_on = true
			r._hold_blend = 1.0
			for i in 20:
				r.animate(1.0 / 60.0, 0.0, false)
				w.place(r, chest, 0.0, r.height / 1.80)
				r.hold_r = w.grip_point
				r.hold_l = w.fore_point
				r.hold_roll = w.aim_dir
			r._curl_r = 0.85
			r._curl_l = 0.85 if w.fore_point != Vector3.ZERO else 0.0
			r.animate(1.0 / 60.0, 0.0, false)
			print("=== %s / %s  hold_r=%s  hold_l=%s" % [
				id, gid,
				str(r.hold_r.snapped(Vector3.ONE * 0.001)),
				str(r.hold_l.snapped(Vector3.ONE * 0.001))])
			for side in ["l", "r"]:
				var grip: Vector3 = r.hold_l if side == "l" else r.hold_r
				if grip == Vector3.ZERO:
					print("   %s hand: no grip target (one-handed) side=%s" % [id, side])
					continue
				var info := _hand_frame(r, side, grip, r.hold_roll)
				if info.is_empty():
					print("   %s hand: no hand bone" % side)
					continue
				print("   hand_%s  wrist=%s  palm_err=%.3f m  facing=%+.2f  across=%+.2f" % [
					side, str((info["wrist"] as Vector3).snapped(Vector3.ONE * 0.001)),
					float(info["err"]), float(info["facing"]), float(info["across"])])
			w.queue_free()
		r.queue_free()
	quit()


## Palm centre and the hand bone's own axes, taken from the POSED global
## transform rather than the cached global_pose (which lags a frame).
func _hand_frame(r: Rig, side: String, grip: Vector3, bore: Vector3) -> Dictionary:
	var idx := r.bone_index("hand_" + side)
	if idx < 0 or r.skel == null:
		return {}
	var xf: Transform3D = r.skel.get_bone_global_pose(idx)
	var wrist: Vector3 = xf.origin
	# Finger direction is the bone's +Y in its own space; the palm normal is +X
	# on the left hand and -X on the right (measured, see rig.gd _aim_hand's doc).
	var fdir := xf.basis.y.normalized()
	var palm := xf.basis.x.normalized()
	if side == "r":
		palm = -palm
	var palm_len: float = float((r.arm_geo.get(side, {}) as Dictionary).get("palm", 0.09))
	var palm_c := wrist + fdir * palm_len
	var to_grip := grip - palm_c
	var facing := 0.0
	if to_grip.length() > 1e-4:
		facing = palm.dot(to_grip.normalized())
	var across := 0.0
	if bore.length() > 1e-4:
		across = fdir.dot(bore.normalized())
	return {"wrist": wrist, "err": to_grip.length(), "facing": facing, "across": across}