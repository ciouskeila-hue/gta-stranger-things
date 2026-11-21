extends SceneTree
## With the support palm now lifted onto the surface, the curl needed to close
## the fingers is a different number than it was when the palm was buried.
##
## The old value (0.85 of CURL_MAX 1.35 = 1.148 rad total over three joints,
## ~66 degrees) is roughly half a fist. A hand holding a 3 cm tube needs about
## 90-110 degrees total. So sweep the curl against the real triangle distance and
## report the value that minimises the worst fingertip gap — and where it stops
## improving, because an over-curled hand drives the tips back into the wood.

const CURLS := [0.7, 0.85, 1.0, 1.15, 1.3, 1.45]


func _initialize() -> void:
	await process_frame
	for id in ["hopper", "eleven", "carla"]:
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
		for curl in CURLS:
			# Straight into the plan, after animate() has already run this frame,
			# so nothing overwrites it before the measurement.
			Humanoid.set_curl(r.skel, r.fingers, {"l": float(curl), "r": float(curl)})
			await process_frame
			var out: Array = []
			for side in ["l", "r"]:
				var plan: Dictionary = r.fingers.get(side, {})
				if plan.is_empty():
					continue
				var worst := 0.0
				var gaps: Array = []
				for c in plan["chains"]:
					var joints: Array = c["joints"]
					var last := int(joints[joints.size() - 1])
					var d := _nearest(surf, r.skel.get_bone_global_pose(last).origin)
					worst = maxf(worst, d)
					gaps.append("%.3f" % d)
				out.append("%s worst=%.3f [%s]" % [side, worst, " ".join(gaps)])
			print("  curl=%.2f  %s" % [curl, "   ".join(out)])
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
		if n.length() > 1e-12:
			var nn := n.normalized()
			if _inside(p, a, b, c, nn):
				d = minf(d, absf((p - a).dot(nn)))
		best = minf(best, d)
	return best


func _inside(p: Vector3, a: Vector3, b: Vector3, c: Vector3, n: Vector3) -> bool:
	for e in [[a, b], [b, c], [c, a]]:
		var e0: Vector3 = e[0]
		var e1: Vector3 = e[1]
		if (e1 - e0).cross(p - e0).dot(n) < -1e-9:
			return false
	return true