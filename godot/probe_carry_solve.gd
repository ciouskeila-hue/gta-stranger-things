extends SceneTree
## Does the new carry solve actually put the left hand on the gun, and how far
## does the bore swing off the body's forward axis?

func _initialize() -> void:
	for id in ["hopper", "eleven", "carla", "mike"]:
		var r := Rig.new()
		get_root().add_child(r)
		r.build(id)
		var w := Weapon.new()
		get_root().add_child(w)
		w.equip("shotgun")
		var rg: Dictionary = r.arm_geo.get("r", {})
		if rg.is_empty():
			print("=== %s: no arms" % id)
			r.queue_free()
			w.queue_free()
			continue
		var chest: float = (rg["root"] as Vector3).y
		r.hold_on = true
		r._hold_blend = 1.0
		for i in 3:
			r.animate(1.0 / 60.0, 0.0, false)
			w.place(r, chest, 0.0, r.height / 1.80)
			r.hold_r = w.grip_point
			r.hold_l = w.fore_point
			r.hold_roll = w.aim_dir
		var lg: Dictionary = r.arm_geo.get("l", {})
		var left_root: Vector3 = lg.get("root", Vector3.ZERO)
		var ll: float = float(lg.get("len", 0.0))
		var yaw_deg := rad_to_deg(atan2(w.aim_dir.x, w.aim_dir.z))
		print("=== %s" % id)
		print("   solved=%s  fore=%.3f  yaw=%.1f deg  aim_dir=%s" % [
			str(w._carry_solved), w._carry_fore, yaw_deg,
			str(w.aim_dir.snapped(Vector3.ONE * 0.01))])
		print("   grip=%s  fore_pt=%s" % [
			str(w.grip_point.snapped(Vector3.ONE * 0.01)),
			str(w.fore_point.snapped(Vector3.ONE * 0.01))])
		if w.fore_point != Vector3.ZERO:
			var df := (w.fore_point - left_root).length()
			print("   fore dist from left shoulder=%.3f  reach=%.3f  %s" % [
				df, ll, "REACH" if df <= ll else "OUT OF REACH"])
		else:
			print("   fore_point ZERO  (one-handed)")
		# Where along the gun is the left hand, in metres from the receiver?
		var along := (w.fore_point - w.grip_point).length() if w.fore_point != Vector3.ZERO else 0.0
		print("   fore %.3f m along the bore from the receiver" % along)
		print("   muzzle=%s  (should be ~0.72 along the bore past the grip)" % [
			str(w.muzzle_point.snapped(Vector3.ONE * 0.01))])
		var spine := Vector3(0.0, 0.0, 1.0)
		print("   bore vs +Z (rig forward): %.1f deg" % [
			rad_to_deg(acos(clampf(w.aim_dir.dot(spine), -1.0, 1.0)))])
		r.queue_free()
		w.queue_free()
	quit()