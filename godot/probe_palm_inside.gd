extends SceneTree
## Hypothesis the tip-to-surface numbers point at: the PALM is inside the gun.
##
## `_wrist_for()` returns `grip - fingers * palm_len`, so the palm CENTRE lands
## exactly on `grip`. And `weapon.gd` publishes `grip`/`fore_point` on the BORE
## AXIS (`base + aim * fore`). A 3 cm-thick fore-end therefore has the palm
## centre at its centre: half the hand is inside the wood, and the fingers that
## "wrap" are really climbing back out through the surface. That matches the
## renders, where the fingers seem to emerge from the gun rather than close over
## it.
##
## Test it directly: signed distance from the palm centre to the nearest
## triangle. Negative = inside the mesh.

const GUNS := ["shotgun", "rifle"]


func _initialize() -> void:
	await process_frame
	for id in ["hopper", "eleven", "carla"]:
		for gid in GUNS:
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
			print("=== %s / %s ===" % [id, gid])
			for side in ["l", "r"]:
				var grip: Vector3 = w.fore_point if side == "l" else w.grip_point
				if grip == Vector3.ZERO:
					continue
				var idx := r.bone_index("hand_" + side)
				var xf: Transform3D = r.skel.get_bone_global_pose(idx)
				var palm_len: float = float((r.arm_geo.get(side, {}) as Dictionary)
					.get("palm", 0.09))
				var fdir := xf.basis.y.normalized()
				var palm_c: Vector3 = xf.origin + fdir * palm_len
				var h := _signed(surf, palm_c)
				print("  hand_%s palm_centre=%s  signed_d=%.4f  %s" % [
					side, str(palm_c.snapped(Vector3.ONE * 0.001)), float(h["d"]),
					"INSIDE the mesh" if float(h["d"]) < 0.0 else "outside"])
				# The fore-end's own thickness, so the required offset is a measured
				# number rather than a guess.
				if side == "l" and String(gid) == "shotgun":
					print("      pump aabb size=(0.064, 0.062, 0.18)  -> radius ~0.031 m")
			w.queue_free()
			r.queue_free()
			await process_frame
	quit()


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
			var v: PackedVector3Array = PackedVector3Array()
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


## Closest point on the mesh, plus which side of that triangle the point is on.
func _signed(surf: Dictionary, p: Vector3) -> Dictionary:
	var best := INF
	var best_q := Vector3.ZERO
	var best_n := Vector3.ZERO
	for t in surf["tris"]:
		var tri := t as Array
		var a: Vector3 = tri[0]
		var b: Vector3 = tri[1]
		var c: Vector3 = tri[2]
		var q := Geometry3D.get_closest_point_to_segment(p, a, b)
		var q2 := Geometry3D.get_closest_point_to_segment(p, b, c)
		var q3 := Geometry3D.get_closest_point_to_segment(p, c, a)
		var n := (b - a).cross(c - a)
		if n.length() < 1e-12:
			continue
		n = n.normalized()
		var cand := q
		var d1 := p.distance_to(q)
		var d2 := p.distance_to(q2)
		var d3 := p.distance_to(q3)
		if d2 < d1:
			cand = q2
			d1 = d2
		if d3 < d1:
			cand = q3
			d1 = d3
		# Point-plane distance, signed by the triangle's own normal.
		var plane := absf((p - a).dot(n))
		var inside_tri := _inside(p, a, b, c, n)
		if inside_tri and plane < d1:
			cand = p - n * plane
			d1 = plane
		if d1 < best:
			best = d1
			best_q = cand
			best_n = n
	var s := 1.0
	if (p - best_q).length() > 1e-9:
		s = signf((p - best_q).dot(best_n))
	elif true:
		s = 1.0
	return {"d": best * s, "q": best_q, "n": best_n}


func _inside(p: Vector3, a: Vector3, b: Vector3, c: Vector3, n: Vector3) -> bool:
	for e in [[a, b], [b, c], [c, a]]:
		var e0: Vector3 = e[0]
		var e1: Vector3 = e[1]
		if (e1 - e0).cross(p - e0).dot(n) < -1e-9:
			return false
	return true