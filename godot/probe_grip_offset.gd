extends SceneTree
## Empirical fix for the grip: how far must the palm sit OFF the bore axis?
##
## The books place the palm centre exactly on the bore line. Measured half
## thickness of the parts actually being held: pump 0.032 m, magtube 0.0125 m,
## receiver 0.016 m. So on the fore-end the palm is buried ~3 cm deep and the
## fingers come back out through the wood — which is what every close-up shows.
##
## Sweep an offset along the palm normal and report, for each side:
##   palm_sd   signed distance of the palm centre from the nearest triangle
##   worst     worst fingertip distance
## The right answer is a small POSITIVE palm_sd (hand beside the wood, not in it)
## with the smallest `worst`. Zero palm_sd means the skin is in contact.

const OFFSETS := [0.0, 0.01, 0.02, 0.03, 0.04, 0.05]
const IDS := ["hopper", "eleven", "carla"]


func _initialize() -> void:
	await process_frame
	for id in IDS:
		var r := Rig.new()
		get_root().add_child(r)
		r.build(String(id))
		var w := Weapon.new()
		get_root().add_child(w)
		w.equip("shotgun")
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
		# What the left hand is ACTUALLY holding: report where along the bore the
		# fore point sits, against the pump's own span (0.39-0.57 m ahead).
		var bore: Vector3 = w.aim_dir.normalized()
		var fwd: float = (w.fore_point - w.grip_point).dot(bore)
		print("  fore station along bore = %.3f m   (pump spans 0.39-0.57)" % fwd)
		for side in ["l", "r"]:
			var grip: Vector3 = w.fore_point if side == "l" else w.grip_point
			var g: Dictionary = r.arm_geo.get(side, {})
			if grip == Vector3.ZERO or g.is_empty():
				continue
			var palm_len: float = float(g.get("palm", 0.09))
			var ydir: Vector3 = r._hand_dir(side, grip - (g["root"] as Vector3), bore)
			# Palm normal, same rule `_aim_hand` builds: the basis X column.
			var x := _palm_normal(side, bore)
			var row: Array = []
			for off in OFFSETS:
				var wrist: Vector3 = grip - ydir * palm_len - x * float(off)
				r.skel.set_bone_global_pose_override(r.bone_index("hand_" + side),
					Transform3D(Basis(x, ydir, x.cross(ydir).normalized()), wrist), 1.0, true)
				await process_frame
				var palm_sd := _signed(surf, wrist + ydir * palm_len)
				var worst := 0.0
				for c in (r.fingers.get(side, {}) as Dictionary).get("chains", []):
					var joints: Array = c["joints"]
					var last := int(joints[joints.size() - 1])
					worst = maxf(worst, _signed(surf,
						r.skel.get_bone_global_pose(last).origin))
				row.append("%+.3f/%.3f" % [palm_sd, worst])
			print("  hand_%s palm_sd/worst per off%s : %s" % [
				side, str(OFFSETS), " ".join(row)])
		w.queue_free()
		r.queue_free()
		await process_frame
	quit()


func _palm_normal(side: String, bore: Vector3) -> Vector3:
	var b := bore.normalized()
	var inward := Vector3(1.0, 0.0, 0.0) if side == "r" else Vector3(-1.0, 0.0, 0.0)
	var x := inward - b * inward.dot(b)
	if x.length() < 1e-3:
		x = inward
	x = x.normalized()
	if side == "r":
		x = -x
	return x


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


func _signed(surf: Dictionary, p: Vector3) -> float:
	var best := INF
	var bq := Vector3.ZERO
	var bn := Vector3.ZERO
	for t in surf["tris"]:
		var tri := t as Array
		var a: Vector3 = tri[0]
		var b: Vector3 = tri[1]
		var c: Vector3 = tri[2]
		var q := Geometry3D.get_closest_point_to_segment(p, a, b)
		var q2 := Geometry3D.get_closest_point_to_segment(p, b, c)
		var q3 := Geometry3D.get_closest_point_to_segment(p, c, a)
		var d1 := p.distance_to(q)
		var cand := q
		var d2 := p.distance_to(q2)
		if d2 < d1:
			d1 = d2
			cand = q2
		var d3 := p.distance_to(q3)
		if d3 < d1:
			d1 = d3
			cand = q3
		var n := (b - a).cross(c - a)
		if n.length() > 1e-12:
			n = n.normalized()
			if _inside(p, a, b, c, n):
				var pl := absf((p - a).dot(n))
				if pl < d1:
					d1 = pl
					cand = p - n * pl
					bn = n
		if d1 < best:
			best = d1
			bq = cand
	if bn == Vector3.ZERO:
		return best
	return best * signf((p - bq).dot(bn))


func _inside(p: Vector3, a: Vector3, b: Vector3, c: Vector3, n: Vector3) -> bool:
	for e in [[a, b], [b, c], [c, a]]:
		var e0: Vector3 = e[0]
		var e1: Vector3 = e[1]
		if (e1 - e0).cross(p - e0).dot(n) < -1e-9:
			return false
	return true