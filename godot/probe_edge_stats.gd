extends SceneTree
## What does the mesh actually look like at REST?
##
## Three repair attempts all made the tears worse, which means I have been
## treating a symptom whose cause I have not measured. Before touching a weight
## again: what are the edge lengths, how are the skin influence counts
## distributed, and — the thing that would explain everything — are there
## vertices that share a POSITION but not a bone set? Duplicated seams are normal
## in an exported mesh; duplicated seams with different weights are a guaranteed
## tear, and every nearest-bone or per-influence rewrite I tried would have made
## them worse.
##
##   & $g --path <proj> -s probe_edge_stats.gd

const IDS := ["mike", "hopper", "eleven", "carla"]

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
	var meshes: Array = []
	_collect(rig, meshes)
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
		print("=== %s  surf0 verts=%d tris=%d binds=%d bones=%d" % [
			id, nv, idx.size() / 3, m.skin.get_bind_count(), sk.get_bone_count()])
		# infleunce-count histogram
		var hist := {}
		var wsum_bad := 0
		var unweighted := 0
		for v in nv:
			var c := 0
			var s := 0.0
			for k in 4:
				var w := float(weights[v * 4 + k])
				if w > 1e-5:
					c += 1
					s += w
			hist[c] = int(hist.get(c, 0)) + 1
			if absf(s - 1.0) > 0.01:
				wsum_bad += 1
			if c == 0:
				unweighted += 1
		var ks: Array = hist.keys()
		ks.sort()
		var hs: Array = []
		for k in ks:
			hs.append("%d infl:%d" % [int(k), int(hist[k])])
		print("  %s" % ", ".join(hs))
		print("  weights not summing to 1: %d   unweighted: %d" % [wsum_bad, unweighted])
		# edge lengths
		var lens: Array = []
		var seen := {}
		var i := 0
		while i + 2 < idx.size():
			for pr in [[idx[i], idx[i + 1]], [idx[i + 1], idx[i + 2]],
					[idx[i + 2], idx[i]]]:
				var a := int(pr[0])
				var b := int(pr[1])
				if a < 0 or b < 0 or a >= nv or b >= nv or a == b:
					continue
				var key := mini(a, b) * 100000 + maxi(a, b)
				if seen.has(key):
					continue
				seen[key] = true
				lens.append([verts[a].distance_to(verts[b]), a, b])
			i += 3
		lens.sort_custom(func(x, y): return float(x[0]) < float(y[0]))
		var n := lens.size()
		print("  edges=%d  min %.5f  p50 %.4f  p99 %.4f  max %.4f m" % [
			n, float(lens[0][0]), float(lens[n / 2][0]),
			float(lens[int(n * 0.99)][0]), float(lens[n - 1][0])])
		# coincident vertices ("seams"): same position, different influence set
		var buckets := {}
		for v in nv:
			var q := verts[v]
			var key := "%d_%d_%d" % [roundi(q.x * 2000.0), roundi(q.y * 2000.0),
				roundi(q.z * 2000.0)]
			if not buckets.has(key):
				buckets[key] = []
			(buckets[key] as Array).append(v)
		var seam_groups := 0
		var seam_verts := 0
		var seam_diff := 0
		for key in buckets:
			var g: Array = buckets[key]
			if g.size() < 2:
				continue
			seam_groups += 1
			seam_verts += g.size()
			var first := _wkey(bones, weights, int(g[0]))
			for j in range(1, g.size()):
				if _wkey(bones, weights, int(g[j])) != first:
					seam_diff += 1
					break
		print("  coincident groups=%d (%d verts); groups whose duplicates DISAGREE on weights=%d" % [
			seam_groups, seam_verts, seam_diff])


func _wkey(bones: PackedInt32Array, weights: PackedFloat32Array, v: int) -> String:
	var parts: Array = []
	for k in 4:
		var w := float(weights[v * 4 + k])
		if w > 1e-5:
			parts.append("%d:%.2f" % [int(bones[v * 4 + k]), w])
	return ",".join(parts)


func _collect(n: Node, out: Array) -> void:
	if n is MeshInstance3D:
		out.append(n)
	for c in n.get_children():
		_collect(c, out)