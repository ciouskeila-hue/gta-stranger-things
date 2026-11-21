extends SceneTree
## Which way is the surface, from the grip point the weapon publishes?
##
## The left hand improved a lot when the palm was lifted 2 cm out along its
## palm normal; the right hand got WORSE. That is expected once stated plainly:
## the palm normal is horizontal (across the body), but the trigger hand grips
## the RECEIVER/TRIGGER GUARD, which `probe_gun_parts` measured at y = -0.039
## and -0.063 in the gun's own frame while the barrel sits at +0.015. So the
## right hand needs the palm pushed DOWN, not sideways, and one constant cannot
## serve both.
##
## Measure the direction instead of guessing it: from the grip point to the
## NEAREST triangle, and the distance to it. That vector is, by construction, the
## shortest path from the bore line to the held surface.

const GUNS := ["shotgun", "rifle", "revolver", "pistol"]


func _initialize() -> void:
	await process_frame
	for id in ["hopper", "eleven", "carla"]:
		for gid in GUNS:
			var r := Rig.new()
			get_root().add_child(r)
			r.build(String(id))
			var w := Weapon.new()
			get_root().add_child(w)
			if not w.DEFS.has(String(gid)):
				w.queue_free()
				r.queue_free()
				continue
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
				var q := _nearest(surf, grip)
				var off := (q["p"] as Vector3) - grip
				# Express the offset in the gun's own axes so the numbers can be
				# read as "down", "outboard", "forward" rather than as world XYZ.
				var bore: Vector3 = w.aim_dir.normalized()
				var up := Vector3.UP
				var out := bore.cross(up).normalized()
				print("  hand_%s d=%.3f m  offset=%s  along=%+.3f out=%+.3f up=%+.3f" % [
					side, off.length(), str(off.snapped(Vector3.ONE * 0.001)),
					off.dot(bore), off.dot(out), off.dot(up)])
			w.queue_free()
			r.queue_free()
			await process_frame
	quit()


func _surface(root: Node3D) -> Dictionary:
	var tris: Array = []
	if root == null:
		return {}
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


func _nearest(surf: Dictionary, p: Vector3) -> Dictionary:
	var best := INF
	var bp := Vector3.ZERO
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
			cand = q3
		# Interior hit: the point is directly over the triangle.
		var n := (b - a).cross(c - a)
		if n.length() > 1e-12:
			var nn := n.normalized()
			if _inside(p, a, b, c, nn):
				var pl := absf((p - a).dot(nn))
				if pl < d1:
					d1 = pl
					cand = p - nn * pl
		if d1 < best:
			best = d1
			bp = cand
	return {"p": bp, "d": best}


func _inside(p: Vector3, a: Vector3, b: Vector3, c: Vector3, n: Vector3) -> bool:
	for e in [[a, b], [b, c], [c, a]]:
		var e0: Vector3 = e[0]
		var e1: Vector3 = e[1]
		if (e1 - e0).cross(p - e0).dot(n) < -1e-9:
			return false
	return true