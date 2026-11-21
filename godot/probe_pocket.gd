extends SceneTree
## Does a shoulder-pocket carry work at all? Put the stock in the right shoulder
## pocket and ask how far the fore-end / magazine tube lands from the LEFT shoulder
## for a fan of inboard yaws. The two-handed chest carry solved the reach but put
## the right elbow across the hero's face, so this is the pose that has to work.

func _initialize() -> void:
	for id in ["hopper", "eleven", "carla", "mike"]:
		var r := Rig.new()
		get_root().add_child(r)
		r.build(id)
		var rg: Dictionary = r.arm_geo.get("r", {})
		var lg: Dictionary = r.arm_geo.get("l", {})
		if rg.is_empty() or lg.is_empty():
			r.queue_free()
			continue
		var sh: Vector3 = rg["root"]
		var lroot: Vector3 = lg["root"]
		var reach: float = float(rg["len"])
		var lreach: float = float(lg["len"])
		var s: float = r.height / 1.80
		print("=== %s  Rsh=%s  Lsh=%s  reach=%.3f  lreach=%.3f  scale=%.2f" % [
			id, str(sh.snapped(Vector3.ONE * 0.01)), str(lroot.snapped(Vector3.ONE * 0.01)),
			reach, lreach, s])
		# Shoulder pocket: just inboard and below the right shoulder joint.
		var pocket := sh + Vector3(0.055 * s, -0.045 * s, -0.02 * s)
		for yaw_deg in [10, 15, 20, 25, 30, 35]:
			var yaw := deg_to_rad(float(yaw_deg))
			var rot := Basis(Vector3.UP, yaw)
			var line := "   yaw=%2d " % yaw_deg
			for slide in [0.18, 0.24, 0.30, 0.36, 0.40]:
				var pt: Vector3 = pocket + rot * Vector3(0, 0, slide)
				var d := (pt - lroot).length()
				line += " s%.2f:%.2f%s" % [slide, d, "*" if d <= lreach * 0.90 else " "]
			print(line)
		r.queue_free()
	quit()