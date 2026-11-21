extends SceneTree
## Are the fingers curling toward the PALM, and are they spread apart?
##
## The hand bone is now correctly oriented (fingers along the bore, palm inward),
## but the render still shows a splayed fan. Two different faults look the same
## on screen: a curl with the wrong sign (fingers bend AWAY from the palm) and a
## rest pose with the fingers fanned out (they bend the right way but never come
## together). Measure both instead of guessing.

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
		print("=== %s  curl=l%.2f r%.2f" % [id, r._curl_l, r._curl_r])
		for side in ["l", "r"]:
			var hi := r.skel.find_bone("hand_" + side)
			if hi < 0:
				continue
			var hb: Basis = r.skel.get_bone_global_pose(hi).basis
			var hp: Vector3 = r.skel.get_bone_global_pose(hi).origin
			var sgn := 1.0 if side == "l" else -1.0
			var palm := (hb * Vector3(sgn, 0.0, 0.0)).normalized()
			print("  --- hand_%s  wrist=%s  palm=%s" % [
				side, str(hp.snapped(Vector3.ONE * 0.001)),
				str(palm.snapped(Vector3.ONE * 0.01))])
			var tips := {}
			for digit in ["index", "middle", "ring", "little", "thumb"]:
				var distal := "%s_03_%s" % [digit, side] if digit != "thumb" \
					else "thumb_03_%s" % side
				var ti := r.skel.find_bone(distal)
				if ti < 0:
					print("     %-7s no bone %s" % [digit, distal])
					continue
				var tp: Vector3 = r.skel.get_bone_global_pose(ti).origin
				var v := tp - hp
				tips[digit] = v.normalized()
				# Distance along the palm normal: positive means the fingertip is
				# on the palm side, i.e. curled the right way.
				print("     %-7s tip=%s  |v|=%.3f  palm_side=%+.3f  %s" % [
					digit, str(tp.snapped(Vector3.ONE * 0.001)), v.length(),
					v.dot(palm),
					"CURLED" if v.dot(palm) > 0.01 else "AWAY"])
			# Splay: angle between neighbouring finger directions.
			var order := ["index", "middle", "ring", "little"]
			var line := ""
			for k in range(order.size() - 1):
				if tips.has(order[k]) and tips.has(order[k + 1]):
					var ang := rad_to_deg(acos(clampf(
						(tips[order[k]] as Vector3).dot(tips[order[k + 1]] as Vector3),
						-1.0, 1.0)))
					line += "%s-%s=%.0f  " % [order[k], order[k + 1], ang]
			print("     splay: %s" % line)
		r.queue_free()
		w.queue_free()
	quit()