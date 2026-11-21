extends SceneTree
## Distance from every skin influence to the bone that owns it, as a histogram.
##
## Three repair attempts used guessed thresholds and all three were worse than no
## repair. The threshold is a FACT about these assets, so measure it instead of
## guessing: for each vertex/influence pair, how far is the vertex from the rest
## SEGMENT of the bone that influence names, and how does that split by bone?
##
## A legitimate influence sits within that limb's own thickness. A stray one from
## another limb sits much further. If those two populations overlap, no per-
## influence distance test can separate them and the whole approach is wrong.
##
##   & $g --path <proj> -s probe_skin_dist.gd

const IDS := ["mike", "hopper", "eleven", "carla"]
const BINS := [0.05, 0.10, 0.15, 0.20, 0.25, 0.30, 0.40, 0.50, 0.75, 1.0, 99.0]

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
	for id in IDS:
		if String(_main.player.rig.rig_id) != id:
			_main.call("_swap_hero", id)
			for i in 10:
				await process_frame
		_analyse(id, _main.player.rig)
	quit()


func _analyse(id: String, rig: Node3D) -> void:
	var sk: Skeleton3D = rig.get("skel") as Skeleton3D
	var n := sk.get_bone_count()
	var seg_a := PackedVector3Array()
	var seg_b := PackedVector3Array()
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
	var hist := PackedInt32Array()
	hist.resize(BINS.size())
	var per_bone := {}
	var total := 0
	for mi in meshes:
		var m: MeshInstance3D = mi
		if m.mesh == null or m.skin == null:
			continue
		var arr: Array = m.mesh.surface_get_arrays(0)
		var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
		var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
		var weights: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
		var nv := verts.size()
		var usable := mini(n, m.skin.get_bind_count())
		for v in nv:
			for k in 4:
				var o := v * 4 + k
				if o >= bones.size():
					break
				var bi := int(bones[o])
				var w := float(weights[o])
				if w <= 1e-5 or bi < 0 or bi >= usable:
					continue
				# influences weighted by their strength: a 0.02 influence dragging
				# the vertex is not the same problem as a 0.30 one.
				var d := _seg_dist(verts[v], seg_a[bi], seg_b[bi])
				var slot := BINS.size() - 1
				for b in BINS.size():
					if d <= float(BINS[b]):
						slot = b
						break
				hist[slot] += int(roundi(w * 100.0))
				total += int(roundi(w * 100.0))
				var nm := sk.get_bone_name(bi)
				if not per_bone.has(nm):
					per_bone[nm] = [0.0, 0.0, 0.0]   # sum w, sum w*d, max d
				var e: Array = per_bone[nm]
				e[0] = float(e[0]) + w
				e[1] = float(e[1]) + w * d
				e[2] = maxf(float(e[2]), d)
	print("=== %s  influence-weighted distance histogram (1/100 weight units)" % id)
	var line := ""
	for b in BINS.size():
		line += "%.2f:%d  " % [float(BINS[b]), hist[b]]
	print("  " + line)
	var bad := 0
	for b in BINS.size():
		if float(BINS[b]) >= 0.30:
			bad += hist[b]
	print("  weight mass beyond 0.30 m: %.1f%%   beyond 0.50 m: %.1f%%" % [
		100.0 * float(bad) / maxf(float(total), 1.0),
		100.0 * float(hist[BINS.size() - 1]) / maxf(float(total), 1.0)])
	# Per-bone mean distance: a limb's own thickness, measured.
	var rows: Array = []
	for nm in per_bone:
		var e: Array = per_bone[nm]
		if float(e[0]) < 0.5:
			continue
		rows.append([float(e[1]) / float(e[0]), String(nm), float(e[0]), float(e[2])])
	rows.sort_custom(func(x, y): return float(x[0]) > float(y[0]))
	print("  worst bones by weight-mean distance (mass >= 0.5):")
	for r in rows.slice(0, 10):
		print("    %-18s mean %.3fm max %.3fm mass %.2f" % [
			String(r[1]), float(r[0]), float(r[3]), float(r[2])])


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