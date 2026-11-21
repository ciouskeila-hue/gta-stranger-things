extends SceneTree
## Forensics on the worst torn edges at the weapon hold.
##
## The aggregate counts say a repair helped or hurt; they do not say WHY a given
## edge tears. This dumps the worst edges one at a time with everything needed to
## decide the diagnosis:
##   rest gap, posed gap        — how far the skin sheet is actually pulled
##   dominant bone per endpoint — what the two ends are bound to
##   seg distance per endpoint  — how far each vertex sits from the rest SEGMENT
##                                of the bone that owns it
##   full weight set            — whether a stray 3rd/4th influence is the culprit
##
## A vertex whose seg distance is far larger than its neighbour's is mis-bound.
## A pair whose seg distances are both small but which are bound to bones that
## separate is a pose the mesh cannot take, and the fix is in the rig, not here.
##
##   & $g --path <proj> -s probe_tear_forensics.gd

const DT := 1.0 / 60.0
const ID := "mike"
const TOP := 14

var _main: Node3D


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	_main = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	get_root().add_child(_main)
	for i in 40:
		await process_frame
	_main.call("freeze_quality", 0.5, 2)
	_main.set_process(false)
	_main.set_physics_process(false)
	if String(_main.player.rig.rig_id) != ID:
		_main.call("_swap_hero", ID)
		for i in 10:
			await process_frame
	var rig: Node3D = _main.player.rig
	# The real game state: Combat drives the hold every frame.
	for i in 80:
		_main.call("_process", DT)
		await process_frame
	_analyse(rig)
	quit()


func _analyse(rig: Node3D) -> void:
	var sk: Skeleton3D = rig.get("skel") as Skeleton3D
	var seg_a := PackedVector3Array()
	var seg_b := PackedVector3Array()
	var n := sk.get_bone_count()
	seg_a.resize(n)
	seg_b.resize(n)
	for i in n:
		var rt := sk.get_bone_global_rest(i).origin
		seg_a[i] = rt
		seg_b[i] = rt
	for i in n:
		for c in n:
			if sk.get_bone_parent(c) == i:
				seg_b[i] = sk.get_bone_global_rest(c).origin
				break
	var meshes: Array = []
	_collect(rig, meshes)
	var rows: Array = []
	for mi in meshes:
		var m: MeshInstance3D = mi
		if m.mesh == null or m.skin == null:
			continue
		var arr: Array = m.mesh.surface_get_arrays(0)
		var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
		var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
		var weights: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
		var idx: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
		var nv := verts.size()
		var rp := PackedVector3Array()
		var pp := PackedVector3Array()
		rp.resize(nv)
		pp.resize(nv)
		for v in nv:
			var r := Vector3.ZERO
			var q := Vector3.ZERO
			var ws := 0.0
			for k in 4:
				var o := v * 4 + k
				if o >= bones.size():
					break
				var bi := int(bones[o])
				var w := float(weights[o])
				if w <= 0.0 or bi < 0 or bi >= sk.get_bone_count() \
						or bi >= m.skin.get_bind_count():
					continue
				ws += w
				var bind := m.skin.get_bind_pose(bi)
				r += (sk.get_bone_global_rest(bi) * bind) * verts[v] * w
				q += (sk.get_bone_global_pose(bi) * bind) * verts[v] * w
			if ws > 1e-4:
				r /= ws
				q /= ws
			rp[v] = r
			pp[v] = q
		var seen := {}
		var i := 0
		while i + 2 < idx.size():
			for pair in [[idx[i], idx[i + 1]], [idx[i + 1], idx[i + 2]],
					[idx[i + 2], idx[i]]]:
				var a := int(pair[0])
				var b := int(pair[1])
				if a < 0 or b < 0 or a >= nv or b >= nv:
					continue
				var key := mini(a, b) * 100000 + maxi(a, b)
				if seen.has(key):
					continue
				seen[key] = true
				var rr := rp[a].distance_to(rp[b])
				if rr < 1e-4:
					continue
				var gap := pp[a].distance_to(pp[b])
				if gap < 0.05:
					continue
				rows.append({
					"gap": gap, "ratio": gap / rr,
					"a": a, "b": b,
					"an": _wname(sk, bones, weights, a, m),
					"bn": _wname(sk, bones, weights, b, m),
					"awa": _wset(sk, bones, weights, a, m),
					"bwa": _wset(sk, bones, weights, b, m),
					"ad": _dom_dist(sk, seg_a, seg_b, verts, bones, weights, a, m),
					"bd": _dom_dist(sk, seg_a, seg_b, verts, bones, weights, b, m),
					"ap": rp[a], "bp": rp[b],
				})
			i += 3
	rows.sort_custom(func(x, y): return float(x["gap"]) > float(y["gap"]))
	print("worst %d edges by absolute gap (>= 0.05 m), %s, weapon hold:" % [
		mini(TOP, rows.size()), ID])
	for r in rows.slice(0, TOP):
		print(" gap %.3fm ratio %4.1fx" % [float(r["gap"]), float(r["ratio"])])
		print("   A %-14s segdist %.3fm w=%s" % [
			String(r["an"]), float(r["ad"]), String(r["awa"])])
		print("   B %-14s segdist %.3fm w=%s" % [
			String(r["bn"]), float(r["bd"]), String(r["bwa"])])
		print("   rest A %s  B %s" % [_v(r["ap"]), _v(r["bp"])])
	# Which bones the tearing pairs actually straddle.
	var hist := {}
	for r in rows.slice(0, 200):
		var k := "%s | %s" % [String(r["an"]), String(r["bn"])]
		hist[k] = int(hist.get(k, 0)) + 1
	var keys: Array = hist.keys()
	keys.sort_custom(func(x, y): return int(hist[x]) > int(hist[y]))
	print("--- bone pairs among the top 200 gaps ---")
	for k in keys.slice(0, 10):
		print("  %-34s %d" % [String(k), int(hist[k])])


func _v(p: Vector3) -> String:
	return "(%.3f %.3f %.3f)" % [p.x, p.y, p.z]


func _dom(sk: Skeleton3D, bones: PackedInt32Array, weights: PackedFloat32Array,
		v: int, m: MeshInstance3D) -> int:
	var dom := -1
	var dw := 0.0
	var usable := mini(sk.get_bone_count(), m.skin.get_bind_count())
	for k in 4:
		var o := v * 4 + k
		if o >= bones.size():
			break
		var bi := int(bones[o])
		var w := float(weights[o])
		if bi < 0 or bi >= usable:
			continue
		if w > dw:
			dw = w
			dom = bi
	return dom


func _wname(sk: Skeleton3D, bones: PackedInt32Array, weights: PackedFloat32Array,
		v: int, m: MeshInstance3D) -> String:
	var d := _dom(sk, bones, weights, v, m)
	return "unbound" if d < 0 else sk.get_bone_name(d)


func _wset(sk: Skeleton3D, bones: PackedInt32Array, weights: PackedFloat32Array,
		v: int, m: MeshInstance3D) -> String:
	var usable := mini(sk.get_bone_count(), m.skin.get_bind_count())
	var parts: Array = []
	for k in 4:
		var o := v * 4 + k
		if o >= bones.size():
			break
		var bi := int(bones[o])
		var w := float(weights[o])
		if w <= 0.0 or bi < 0 or bi >= usable:
			continue
		parts.append("%s %.2f" % [sk.get_bone_name(bi), w])
	return "[" + ", ".join(parts) + "]"


func _dom_dist(sk: Skeleton3D, seg_a: PackedVector3Array, seg_b: PackedVector3Array,
		verts: PackedVector3Array, bones: PackedInt32Array,
		weights: PackedFloat32Array, v: int, m: MeshInstance3D) -> float:
	var d := _dom(sk, bones, weights, v, m)
	if d < 0:
		return -1.0
	return _seg_dist(verts[v], seg_a[d], seg_b[d])


func _seg_dist(p: Vector3, a: Vector3, b: Vector3) -> float:
	var ab := b - a
	var l2 := ab.length_squared()
	if l2 < 1e-9:
		return p.distance_to(a)
	var t := clampf((p - a).dot(ab) / l2, 0.0, 1.0)
	return p.distance_to(a + ab * t)


func _collect(n: Node, out: Array) -> void:
	if n is MeshInstance3D:
		out.append(n)
	for c in n.get_children():
		_collect(c, out)