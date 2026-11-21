extends SceneTree
## "Are the fingers actually ON the gun?" — answered against the real triangles.
##
## Everything measured so far describes the POSE (curl angle, tip distance to a
## mathematical axis). None of it says whether a fingertip is touching the
## shotgun's mesh, which is what the close-up renders are really about. A tip
## 4 cm from the bore axis may be resting on a 4 cm fore-end or floating 6 cm
## off a 1 cm one.
##
## Builds a trimesh collider for the placed weapon, then for each fingertip takes
## the nearest point on the mesh surface. `d_surface` is the number that matters:
## 0.000 means contact, 0.05 means a hand closed around air.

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
			if w.model == null:
				print("%s/%s: no art" % [id, gid])
				w.queue_free()
				r.queue_free()
				continue
			var surf := _surface_query(w.model)
			if surf.is_empty():
				print("%s/%s: no triangles" % [id, gid])
				w.queue_free()
				r.queue_free()
				continue
			# Gun extents, so "4 cm from the axis" can be read against the actual
			# barrel/fore-end thickness instead of a guess.
			var box: AABB = surf["box"]
			print("=== %s / %s  art box size=%s  origin_in_box=%s" % [
				id, gid, str(box.size.snapped(Vector3.ONE * 0.001)),
				str((w.model.global_transform.affine_inverse() * w.global_transform.origin
					- box.position).snapped(Vector3.ONE * 0.001))])
			for side in ["l", "r"]:
				var grip: Vector3 = w.fore_point if side == "l" else w.grip_point
				if grip == Vector3.ZERO:
					continue
				var plan: Dictionary = r.fingers.get(side, {})
				if plan.is_empty():
					continue
				var worst := 0.0
				var parts: Array = []
				for c in plan["chains"]:
					var joints: Array = c["joints"]
					var last := int(joints[joints.size() - 1])
					var tip: Vector3 = r.skel.get_bone_global_pose(last).origin
					var d := _nearest(surf, tip)
					worst = maxf(worst, d)
					parts.append("%s=%.3f" % [
						String(r.skel.get_bone_name(last)).replace("_l", "").replace("_r", ""),
						d])
				print("  hand_%s  %s  worst=%.3f m" % [side, " ".join(parts), worst])
			w.queue_free()
			r.queue_free()
			await process_frame
	quit()


## Flatten the weapon's meshes into one triangle soup in WORLD space, plus the
## full AABB. Meshes are static here, so a one-off flatten is enough.
func _surface_query(root: Node3D) -> Dictionary:
	var tris: Array = []
	var box := AABB()
	var first := true
	var stack: Array = [root]
	while not stack.is_empty():
		var n: Node = stack.pop_back()
		if n is MeshInstance3D and (n as MeshInstance3D).mesh != null:
			var mi := n as MeshInstance3D
			var arr: Array = mi.mesh.surface_get_arrays(0)
			var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
			var idx: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
			var xf := mi.global_transform
			var local := PackedVector3Array()
			for v in verts:
				local.append(xf * v)
			if idx.is_empty():
				for i in range(0, local.size(), 3):
					if i + 2 < local.size():
						tris.append([local[i], local[i + 1], local[i + 2]])
			else:
				for i in range(0, idx.size(), 3):
					if i + 2 < idx.size():
						tris.append([local[idx[i]], local[idx[i + 1]], local[idx[i + 2]]])
			for v in local:
				if first:
					box = AABB(v, Vector3.ZERO)
					first = false
				else:
					box = box.expand(v)
		for c in n.get_children():
			stack.append(c)
	if tris.is_empty():
		return {}
	return {"tris": tris, "box": box}


func _nearest(surf: Dictionary, p: Vector3) -> float:
	var best := INF
	for t in surf["tris"]:
		var tri := t as Array
		var q := Geometry3D.get_closest_point_to_segment(p, tri[0], tri[1])
		var q2 := Geometry3D.get_closest_point_to_segment(p, tri[1], tri[2])
		var q3 := Geometry3D.get_closest_point_to_segment(p, tri[2], tri[0])
		# Point-to-triangle: closest point on the plane if inside, else on an edge.
		best = minf(best, _pt_tri(p, tri[0], tri[1], tri[2],
			q, q2, q3))
	return best


func _pt_tri(p: Vector3, a: Vector3, b: Vector3, c: Vector3,
		qab: Vector3, qbc: Vector3, qca: Vector3) -> float:
	var n := (b - a).cross(c - a)
	var area2 := n.length()
	var d := INF
	# Fully inside test by the three edge cross-products.
	var inside := true
	for e in [[a, b], [b, c], [c, a]]:
		var e0: Vector3 = e[0]
		var e1: Vector3 = e[1]
		var cr := (e1 - e0).cross(p - e0)
		if cr.dot(n) < -1e-9:
			inside = false
			break
	if inside and area2 > 1e-9:
		d = absf((p - a).dot(n.normalized()))
	return minf(d, minf(p.distance_to(qab), minf(p.distance_to(qbc), p.distance_to(qca))))