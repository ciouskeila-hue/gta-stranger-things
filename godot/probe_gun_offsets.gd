extends SceneTree
## Measure, per gun and in the GUN'S OWN frame, the vector from the bore line to
## the nearest piece of held geometry at the two stations the hands use.
##
## The per-rig numbers from `probe_grip_dir.gd` disagreed in direction (hopper's
## support palm 1.9 cm below the bore, carla's 2.2 cm above), which means those
## were measuring different stations, not different guns. Doing it in the gun's
## own frame removes the rig from the question entirely: what is wanted is a
## property of the ART, so `weapon.gd` can carry it as a constant per weapon and
## publish it already rotated into the rig's frame.
##
## Stations are expressed the same way `place()` expresses them: distance forward
## from the gun's origin along +Z, in the weapon node's own space (so before the
## model's PI yaw is applied).

const GUNS := ["shotgun", "rifle", "revolver", "pistol"]
const STATIONS := [0.0, 0.05, 0.10, 0.15, 0.20, 0.30, 0.40, 0.50]


func _initialize() -> void:
	await process_frame
	for gid in GUNS:
		var w := Weapon.new()
		get_root().add_child(w)
		if not w.DEFS.has(String(gid)):
			w.queue_free()
			continue
		w.equip(String(gid))
		if w.model == null:
			print("%s: NO ART" % gid)
			w.queue_free()
			continue
		print("=== %s ===" % gid)
		# Weapon-node-local space: the model sits under the weapon node with a PI
		# yaw, so its triangles are transformed by that yaw and NOT by any rig.
		var yaw := Transform3D(Basis(Vector3.UP, w.model.rotation.y), Vector3.ZERO)
		var tris: Array = []
		var stack: Array = [w.model]
		while not stack.is_empty():
			var n: Node = stack.pop_back()
			if n is MeshInstance3D and (n as MeshInstance3D).mesh != null:
				var mi := n as MeshInstance3D
				var arr: Array = mi.mesh.surface_get_arrays(0)
				var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
				var idx: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
				var xf := yaw * mi.transform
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
		# Bore is +Z in weapon space, but the art's barrel points along -Z after
		# the yaw, so a station is measured along -Z. Confirm by checking which end
		# the muzzle part sits on rather than assuming it.
		var muzzle_z := 0.0
		var stack2: Array = [w.model]
		while not stack2.is_empty():
			var n: Node = stack2.pop_back()
			if n is MeshInstance3D and String(n.name).to_lower().contains("muzzle"):
				muzzle_z = (yaw * (n as MeshInstance3D).transform).origin.z
			for c in n.get_children():
				stack2.append(c)
		var fwd := -1.0 if muzzle_z < 0.0 else 1.0
		print("  muzzle_z=%.3f  -> forward is %+.0fZ" % [muzzle_z, fwd])
		for st in STATIONS:
			var p := Vector3(0.0, 0.0, float(st) * fwd)
			var q := _nearest(tris, p)
			var off: Vector3 = (q["p"] as Vector3) - p
			print("  station %.2f  d=%.3f  offset=Vector3(%.3f, %.3f, %.3f)" % [
				float(st), off.length(), off.x, off.y, off.z])
		w.queue_free()
		await process_frame
	quit()


func _nearest(tris: Array, p: Vector3) -> Dictionary:
	var best := INF
	var bp := Vector3.ZERO
	for t in tris:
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