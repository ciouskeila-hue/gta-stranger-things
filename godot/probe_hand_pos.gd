extends SceneTree
## Where does the hand ACTUALLY end up, versus where the grip point was
## published? The geometry probe only proved the grip was inside reach; it says
## nothing about whether the IK then put the wrist there.

func _initialize() -> void:
	for id in ["hopper", "eleven"]:
		var r := Rig.new()
		get_root().add_child(r)
		r.build(id)
		var w := Weapon.new()
		get_root().add_child(w)
		w.equip("shotgun")
		var rg: Dictionary = r.arm_geo.get("r", {})
		var chest: float = (rg.get("root", Vector3.ZERO) as Vector3).y
		w.place(r, chest, 0.0, r.height / 1.80)
		r.hold_on = true
		r.hold_r = w.grip_point
		r.hold_l = w.fore_point
		r._hold_blend = 1.0
		print("=== %s" % id)
		# Match the real frame order: rig first (which publishes body_shift),
		# then the weapon placed against that same torso offset, then the rig
		# again so the arms solve to the final grip.
		for i in 6:
			r.animate(1.0 / 60.0, 0.0, false)
			w.place(r, chest, 0.0, r.height / 1.80)
			r.hold_r = w.grip_point
			r.hold_l = w.fore_point
			r.animate(1.0 / 60.0, 0.0, false)
		var hr := r.skel.global_transform * r.skel.get_bone_global_pose(
			r.skel.find_bone("hand_r")).origin
		var hl := r.skel.global_transform * r.skel.get_bone_global_pose(
			r.skel.find_bone("hand_l")).origin
		# Compare against where the GUN actually is, not the raw grip number. The
		# grip is rig-local and deliberately carries no torso offset; the weapon
		# adds that offset itself now, so the honest test is hand-vs-gun-node.
		var gun_r: Vector3 = w.global_position
		var gun_l: Vector3 = r.global_transform * (w.fore_point + r.body_shift) \
			if w.fore_point != Vector3.ZERO else Vector3.INF
		print("  gun_at=%s  hand_r=%s  gap=%.3f" % [
			str(gun_r.snapped(Vector3.ONE * 0.001)), str(hr.snapped(Vector3.ONE * 0.001)),
			hr.distance_to(gun_r)])
		print("  fore_at=%s  hand_l=%s  gap=%.3f" % [
			str(gun_l.snapped(Vector3.ONE * 0.001) if gun_l != Vector3.INF else "none"),
			str(hl.snapped(Vector3.ONE * 0.001)),
			hl.distance_to(gun_l) if gun_l != Vector3.INF else -1.0])
		print("  hold_blend=%.2f arm_blend=%.2f" % [r._hold_blend, r._arm_blend])
		r.queue_free()
		w.queue_free()
	quit()