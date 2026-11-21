extends SceneTree
## Pick the carry parameters by measurement instead of by eye.
##
## The close-up renders read as "hand hovering beside the gun": palm centre on
## the bore axis, fingertips 1-4.5 cm off the surface. Two knobs decide that —
## GRIP_DROOP (how far below the bore the fingers start) and the curl amount —
## and guessing them produced the current pose. So sweep both and score each
## combination by the mean fingertip distance to the gun's actual triangles.
##
## Lower is better: 0.000 would be every fingertip resting on the wood. A real
## hand cannot reach 0 on every digit (the fingers are different lengths), so the
## winner is the one that minimises the WORST digit — a grip where one finger
## floats 4.5 cm off is the one that reads as open.

const GUNS := ["shotgun"]
const DROOPS := [0.35, 0.55, 0.75, 0.96, 1.15]
const CURLS := [0.6, 0.75, 0.85, 0.95, 1.0]
const IDS := ["hopper", "eleven", "carla"]


func _initialize() -> void:
	await process_frame
	for gid in GUNS:
		print("########## %s ##########" % gid)
		for id in IDS:
			var r := Rig.new()
			get_root().add_child(r)
			r.build(String(id))
			var w := Weapon.new()
			get_root().add_child(w)
			w.equip(String(gid))
			var chest: float = (r.arm_geo["r"] as Dictionary)["root"].y
			r.hold_on = true
			r._hold_blend = 1.0
			for i in 24:
				r.animate(1.0 / 60.0, 0.0, false)
				w.place(r, chest, 0.0, r.height / 1.80)
				r.hold_r = w.grip_point
				r.hold_l = w.fore_point
				r.hold_roll = w.aim_dir
				await process_frame
			var surf := _surface(w.model)
			if surf.is_empty():
				w.queue_free()
				r.queue_free()
				continue
			print("=== %s ===" % id)
			var best := {"worst": INF, "mean": INF, "drop": 0.0, "curl": 0.0}
			for drop in DROOPS:
				var row: Array = []
				for curl in CURLS:
					var worst := 0.0
					var total := 0.0
					var n := 0
					for side in ["l", "r"]:
						var plan: Dictionary = r.fingers.get(side, {})
						if plan.is_empty():
							continue
						# Re-derive the hand orientation for this droop, exactly the way
						# `_aim_hand` does, but without disturbing the stored state: only
						# the direction knob changes, the wrist solve does not.
						var grip: Vector3 = w.fore_point if side == "l" else w.grip_point
						var g: Dictionary = r.arm_geo.get(side, {})
						if grip == Vector3.ZERO or g.is_empty():
							continue
						var dir := _hand_dir_with_droop(side, grip - (g["root"] as Vector3),
							w.aim_dir, float(drop))
						_apply_hand(r, side, grip + _shift(r), dir)
						Humanoid.set_curl(r.skel, r.fingers, {"l": 0.0, "r": 0.0})
						Humanoid.set_curl(r.skel, r.fingers,
							{side: float(curl)})
						await process_frame
						for c in plan["chains"]:
							var joints: Array = c["joints"]
							var last := int(joints[joints.size() - 1])
							var tip: Vector3 = r.skel.get_bone_global_pose(last).origin
							var d := _nearest(surf, tip)
							worst = maxf(worst, d)
							total += d
							n += 1
					var mean := total / maxf(float(n), 1.0)
					row.append("%.3f" % worst)
					if worst < best["worst"]:
						best = {"worst": worst, "mean": mean, "drop": drop, "curl": curl}
				print("  droop=%.2f  worst per curl %s" % [drop, " ".join(row)])
			print("  BEST droop=%.2f curl=%.2f -> worst=%.3f mean=%.3f" % [
				float(best["drop"]), float(best["curl"]),
				float(best["worst"]), float(best["mean"])])
			w.queue_free()
			r.queue_free()
			await process_frame
	quit()


func _shift(r: Rig) -> Vector3:
	var bs: Variant = r.get("body_shift")
	return (bs as Vector3) if bs is Vector3 else Vector3.ZERO


## `_hand_dir` with the droop as a parameter (the real one uses a const).
func _hand_dir_with_droop(side: String, fallback: Vector3, bore: Vector3,
		droop: float) -> Vector3:
	var b := bore.normalized()
	var inward := Vector3(1.0, 0.0, 0.0) if side == "r" else Vector3(-1.0, 0.0, 0.0)
	var x := inward - b * inward.dot(b)
	if x.length() < 1e-3:
		x = inward
	x = x.normalized()
	if side == "r":
		x = -x
	var y := b * cos(droop) + Vector3(0.0, -1.0, 0.0) * sin(droop)
	y = y - x * y.dot(x)
	return y.normalized() if y.length() > 1e-4 else fallback.normalized()


## Write the hand bone's global pose from the same basis construction `_aim_hand`
## uses, so the sweep measures the orientation the game would really apply.
func _apply_hand(r: Rig, side: String, grip: Vector3, ydir: Vector3) -> void:
	var idx := r.bone_index("hand_" + side)
	if idx < 0:
		return
	var b: Vector3 = r.hold_roll.normalized()
	var inward := Vector3(1.0, 0.0, 0.0) if side == "r" else Vector3(-1.0, 0.0, 0.0)
	var x := inward - b * inward.dot(b)
	if x.length() < 1e-3:
		x = inward
	x = x.normalized()
	if side == "r":
		x = -x
	var y := ydir.normalized()
	var z := x.cross(y)
	z = z.normalized()
	x = y.cross(z).normalized()
	var palm: float = float((r.arm_geo.get(side, {}) as Dictionary).get("palm", 0.09))
	r.skel.set_bone_global_pose_override(idx,
		Transform3D(Basis(x, y, z), grip - y * palm), 1.0, true)


func _surface(root: Node3D) -> Dictionary:
	var tris: Array = []
	var stack: Array = [root]
	while not stack.is_empty():
		var n: Node = stack.pop_back()
		if n is MeshInstance3D and (n as MeshInstance3D).mesh != null:
			var mi := n as MeshInstance3D
			var arr: Array = mi.mesh.surface_get_arrays(0)
			var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
			var idx: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
			var xf := mi.global_transform
			var v := PackedVector3Array()
			for p in verts:
				v.append(xf * p)
			if idx.is_empty():
				for i in range(0, v.size(), 3):
					if i + 2 < v.size():
						tris.append([v[i], v[i + 1], v[i + 2]])
			else:
				for i in range(0, idx.size(), 3):
					if i + 2 < idx.size():
						tris.append([v[idx[i]], v[idx[i + 1]], v[idx[i + 2]]])
		for c in n.get_children():
			stack.append(c)
	return {"tris": tris}


func _nearest(surf: Dictionary, p: Vector3) -> float:
	var best := INF
	for t in surf["tris"]:
		var tri := t as Array
		var a: Vector3 = tri[0]
		var b: Vector3 = tri[1]
		var c: Vector3 = tri[2]
		var d := minf(p.distance_to(Geometry3D.get_closest_point_to_segment(p, a, b)),
			minf(p.distance_to(Geometry3D.get_closest_point_to_segment(p, b, c)),
				p.distance_to(Geometry3D.get_closest_point_to_segment(p, c, a))))
		var n := (b - a).cross(c - a)
		if n.length() > 1e-12 and _inside(p, a, b, c, n.normalized()):
			d = minf(d, absf((p - a).dot(n.normalized())))
		best = minf(best, d)
	return best


func _inside(p: Vector3, a: Vector3, b: Vector3, c: Vector3, n: Vector3) -> bool:
	for e in [[a, b], [b, c], [c, a]]:
		var e0: Vector3 = e[0]
		var e1: Vector3 = e[1]
		if (e1 - e0).cross(p - e0).dot(n) < -1e-9:
			return false
	return true