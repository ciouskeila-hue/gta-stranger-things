extends SceneTree
## Measure every hero rig's build: height, arm length, shoulder spacing. The
## weapon hold is only possible if the arms can physically reach the grip points,
## and Mike's arm_geo reports a 0.2465 m arm on a 1.45 m body, which is about
## 60% of a child's real shoulder-to-wrist length. If that is the actual skeleton
## then no two-handed gun pose can ever be reached and the hold has to be
## solved differently.

func _initialize() -> void:
	for key in ["mike", "hopper", "eleven"]:
		var r := Rig.new()
		var ok: bool = r.build(key)
		if not ok:
			print(key, " BUILD FAILED")
			continue
		print("=== ", key, " height=", r.height)
		var skel: Skeleton3D = _find(r)
		if skel == null:
			print("  no skeleton")
			continue
		for side in ["l", "r"]:
			for b in ["shoulder_", "upperarm_", "lowerarm_", "hand_"]:
				var idx: int = skel.find_bone(b + side)
				if idx >= 0:
					var p: Vector3 = skel.get_bone_global_pose(idx).origin
					print("  %s%s origin=%s len=%.3f" % [b, side, p,
						skel.get_bone_rest(idx).origin.distance_to(
							skel.get_bone_rest(skel.get_bone_parent(idx)).origin)])
		for side in ["l", "r"]:
			var g: Dictionary = r.arm_geo.get(side, {})
			print("  arm_geo ", side, " root=", g.get("root"), " ua=", g.get("ua"),
				" la=", g.get("la"), " len=", g.get("len"))
		# Hand tail in world-ish terms.
		var hd: int = skel.find_bone("hand_r")
		var ft: int = skel.find_bone("foot_r")
		if hd >= 0 and ft >= 0:
			var hp: Vector3 = skel.get_bone_global_pose(hd).origin
			var fp: Vector3 = skel.get_bone_global_pose(ft).origin
			print("  hand_r y=%.3f foot_r y=%.3f  hand is %.0f%% up the body" % [
				hp.y, fp.y, 100.0 * hp.y / maxf(r.height, 0.01)])
		r.free()
	quit()


func _find(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var x := _find(c)
		if x:
			return x
	return null