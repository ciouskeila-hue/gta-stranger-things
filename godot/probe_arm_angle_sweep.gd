extends SceneTree
# Measures, per rig and per gesture, how far the SOLVED upper arm is deflected
# from its rest direction. The jacket-wing defect is bound to this angle, not to
# the hand position: the sleeve geometry ends at z=0.80 and the weights were
# audited clean, so nothing can tear until the arm swings past what the asset
# was scanned in.
#
# The pole must be the same one `_place_arm` uses, or the number is fiction.

const GESTURES := ["explain", "command", "small", "point", "shrug", "count",
	"wave", "think", "open", "cross", "sweep", "emphasize", "dismiss",
	"beckon", "nervous", "nod", "listen"]


func _initialize():
	for id in ["mike", "hopper", "eleven", "carla"]:
		var rig = Rig.new()
		rig.build(id)
		var row := {}
		for ges in GESTURES:
			rig._gesture = ges
			var worst := 0.0
			var worst_ab := 0.0
			var worst_fw := 0.0
			for i in 60:
				rig._t = i * 0.05
				rig._seed = 0.0
				var tg: Dictionary = rig._gesture_targets()
				for side in ["l", "r"]:
					if not tg.has(side):
						continue
					if not rig.arm_geo.has(side):
						continue
					var g: Dictionary = rig.arm_geo[side]
					var sh: Vector3 = g["root"]
					var target: Vector3 = tg[side]
					var sgn := 1.0 if side == "l" else -1.0
					var pole := Vector3(sgn * 0.9, -0.25, -0.6).normalized()
					var res: Array = rig._solve_ik(sh, target, g["ua"], g["la"], pole)
					var mid: Vector3 = res[0]
					var solved: Vector3 = (mid - sh).normalized()
					var rest: Vector3 = (rig.along["upperarm_" + String(side)] as Vector3).normalized()
					var ang: float = rad_to_deg(acos(clampf(solved.dot(rest), -1.0, 1.0)))
					if ang > worst:
						worst = ang
					# split into the two components the asset cares about: how far
					# the elbow went OUT (lateral) and how far it went FORWARD.
					var lateral := rad_to_deg(asin(clampf(solved.y, -1.0, 1.0)))
					var fwd := rad_to_deg(atan2(solved.z, absf(solved.x)))
					worst_ab = maxf(worst_ab, -lateral)
					worst_fw = maxf(worst_fw, fwd)
			row[ges] = [worst, worst_ab, worst_fw]
		var parts := PackedStringArray()
		for ges in GESTURES:
			var r: Array = row[ges]
			parts.append("%s=%.1f/%.1f/%.1f" % [ges, r[0], r[1], r[2]])
		print("%-7s %s" % [id, " ".join(parts)])
		rig.free()
	quit()