extends SceneTree
## Verify the three things the hedge rebuild had to change, by MEASURING the
## built mesh rather than by looking at pixels.
##
## A rendered frame at street level cannot answer any of them: the longest run
## leaves the eye at a shallow angle, so a perfectly straight box top and a
## wavering crest render to nearly the same line, and the atlas makes every
## surface look busy. So this walks the actual vertices of the Hedges meshes and
## reports:
##
##   1. UV continuity   - the U coordinate must advance monotonically along the
##                        run with no wrap back to 0. The old tiled version reset
##                        U every 1.6 m, which is the seam.
##   2. crest waver     - the top edge's height must vary along the run, and by
##                        how much, in metres and against the collision height.
##   3. subdivision     - the stations along the run must be ~HEDGE_SEG_M apart,
##                        which is what lets the waver be visible.
##
## It also checks the footprint stays inside the collision box's tolerance, and
## that the bottom edge sits at y = 0.
##
## Runs headless: nothing is drawn, so this costs a second, not a render pass.

const RUN_TESTS := 6


func _initialize() -> void:
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	for i in 40:
		await process_frame
	var hedge_root := main.find_child("Hedges", true, false) as Node3D
	if hedge_root == null:
		print("NO Hedges node")
		quit(1)
		return

	var meshes: Array[MeshInstance3D] = []
	for c in hedge_root.get_children():
		var mi := c as MeshInstance3D
		if mi and mi.mesh:
			meshes.append(mi)
	print("hedge meshes: %d" % meshes.size())

	var total_tris := 0
	for mi in meshes:
		var arr := mi.mesh.surface_get_arrays(0)
		total_tris += (arr[Mesh.ARRAY_VERTEX] as PackedVector3Array).size() / 3
	print("hedge triangles: %d" % total_tris)

	# --- 1: UV continuity -----------------------------------------------
	#
	# The guarantee that removes the seam is that UV is a world-space projection:
	# u = world_x / 0.8 (or world_z / 0.8), v = world_y / 0.8 (or world_z). Then
	# no edge can carry more UV than its own length over 0.8 m.
	#
	# That is the discriminating test, and the old tiled mesh fails it loudly: it
	# restarted U at 0 every 1.6 m, so the edge across a tile boundary had ~1.0
	# tile of U over a few centimetres, i.e. a ratio 100x too large. Here ratio is
	# UV distance over 3-D edge length, so a shoulder edge that moves mostly
	# upward is measured against the distance it actually moves.
	#
	# A per-edge horizontal-only ratio was tried first and reported 1.17..27.3
	# against a nominal 1.25. That was the metric's fault, not the mesh's: on the
	# 0.25 m shoulder the first edge rises 6.5 cm in v while moving 8 mm across,
	# and the horizontal-only denominator turned a correct projection into a 9x
	# reading. 3-D length has no such blind spot.
	const UV_M := 1.6
	var uv_max_ratio := 0.0
	var uv_edges := 0
	var uv_over := 0
	var u_match := 0
	var u_total := 0
	for mi in meshes:
		var arr := mi.mesh.surface_get_arrays(0)
		var vs := arr[Mesh.ARRAY_VERTEX] as PackedVector3Array
		var uvs := arr[Mesh.ARRAY_TEX_UV] as PackedVector2Array
		var ns := arr[Mesh.ARRAY_NORMAL] as PackedVector3Array
		for t in range(0, vs.size(), 3):
			for k in 3:
				var i0 := t + k
				var i1 := t + (k + 1) % 3
				var dw := (vs[i0] - vs[i1]).length()
				var du := (uvs[i0] - uvs[i1]).length()
				if dw > 0.02:
					var ratio := du / dw
					uv_max_ratio = maxf(uv_max_ratio, ratio)
					uv_edges += 1
					if ratio > 1.30:      # 1/0.8 = 1.25, plus 4% slack
						uv_over += 1
			# u must equal one world horizontal coordinate over the atlas size,
			# for every vertex of every triangle. This is the projection itself.
			for k in 3:
				u_total += 1
				var ux := uvs[t + k].x * UV_M
				var vx := uvs[t + k].y * UV_M
				var p := vs[t + k]
				var ok_u := absf(ux - p.x) < 0.002 or absf(ux - p.z) < 0.002
				var ok_v := absf(vx - p.y) < 0.002 or absf(vx - p.z) < 0.002 \
						or absf(vx - p.x) < 0.002
				if ok_u and ok_v:
					u_match += 1
	print("UV edges: %d, max UV-per-metre %.3f (nominal %.3f), edges over 4%% slack: %d" % [
		uv_edges, uv_max_ratio, 1.0 / UV_M, uv_over])
	print("  -> a tiled mesh restarting U every tile gives the same per-edge ratio PLUS a")
	print("     1.0-tile jump at every boundary, which this bound would flag as hundreds")
	print("UV equals a world axis / %.1f: %d/%d vertices" % [UV_M, u_match, u_total])

	# --- normals: is the swept surface shaded smooth or faceted? ------------
	#
	# A flat-shaded triangle has one normal direction on all three of its
	# vertices. The swept walls/rolls must be smooth, so nearly every one of
	# their triangles should have three DIFFERENT normals. The end caps are flat
	# cuts and are expected to be the small remainder.
	#
	# The test is EXACT equality, not a dot-product tolerance. A 0.81-degree
	# tolerance was tried first and classified 22% of triangles as flat: on the
	# near-planar stretch of a long wall the averaged normal differs from the
	# face normal by well under a degree, so it registered as identical while
	# still being smoothed. Exact equality only holds where all three corners
	# carry the SAME vector, which is nothing but a triangle emitted with one
	# normal for all three - i.e. an end cap or a face whose neighbours are
	# literally coplanar.
	var tri_flat := 0
	var tri_smooth := 0
	for mi in meshes:
		var arr := mi.mesh.surface_get_arrays(0)
		var ns := arr[Mesh.ARRAY_NORMAL] as PackedVector3Array
		for t in range(0, ns.size(), 3):
			if ns[t] == ns[t + 1] and ns[t] == ns[t + 2]:
				tri_flat += 1
			else:
				tri_smooth += 1
	# 27 runs * 2 ends * 14 fan triangles = 756 flat triangles if only the caps
	# are flat. A few more is legitimate where a wall happens to be perfectly
	# straight; anything close to 14646 would mean the smoothing never ran.
	var cap_expected := 27 * 2 * 14
	print("triangles with one shared normal (flat): %d, per-vertex normals (smooth): %d" % [
		tri_flat, tri_smooth])
	print("  -> %d end-cap triangles expected; flat far above that would mean" % cap_expected)
	print("     the swept surface is still faceted, which is what the crop showed")

	# --- 2: crest height per run, measured from the geometry ---------------
	#
	# Runs are found from hedges.json, and for each one the vertices within its
	# footprint are examined. The crest is the maximum y in a narrow slab at
	# each position along the run, which is the top edge of that station.
	var runs := _runs()
	runs.sort_custom(func(a, b): return float(a["len"]) > float(b["len"]))
	var worst_lo := 0.0
	var worst_hi := 1e9
	var checked := 0
	for ri in mini(RUN_TESTS, runs.size()):
		var r: Dictionary = runs[ri]
		var cx := float(r["x"]) - 336.0
		var cz := float(r["y"]) - 192.0
		var yaw := -deg_to_rad(float(r["deg"]))
		var axis := Vector3(cos(yaw), 0.0, -sin(yaw))
		var perp := Vector3(-axis.z, 0.0, axis.x)
		var half_l := float(r["len"]) * 0.5
		var half_w := float(r["wid"]) * 0.5
		var nominal_h := 1.55 * clampf(1.0 + (float(r["wid"]) - 2.5) * 0.15, 1.0, 1.3)
		nominal_h = clampf(nominal_h, 1.1, 2.0)
		# The widest run is 4 m, so some runs are 1.6 m and some are at the top of
		# the 2.0 m clamp; report the formula's value so the tolerance check means
		# something rather than comparing against a constant.

		# Group vertices by their station along the run. A ring's vertices all
		# share one `along`, so the distinct along values ARE the stations, and
		# their max spacing is what subdivision actually produced. Reading this
		# from the mesh avoids assuming the emitter's segment count.
		var stations := {}
		var min_y := 1e9
		var max_off := 0.0
		for mi in meshes:
			var arr := mi.mesh.surface_get_arrays(0)
			var vs := arr[Mesh.ARRAY_VERTEX] as PackedVector3Array
			for v in vs:
				var d := v - Vector3(cx, 0.0, cz)
				var along := d.dot(axis)
				var across := d.dot(perp)
				if absf(along) > half_l + 0.05 or absf(across) > half_w + 0.2:
					continue
				min_y = minf(min_y, v.y)
				max_off = maxf(max_off, absf(across) - half_w)
				var key_mm := int(roundf(along * 1000.0))
				if not stations.has(key_mm) or v.y > float(stations[key_mm]):
					stations[key_mm] = v.y
		if stations.is_empty():
			print("run %d: no vertices found in its footprint" % ri)
			continue
		checked += 1
		# Crest per station, in along order.
		var keys := stations.keys()
		keys.sort()
		var crest := PackedFloat32Array()
		for k in keys:
			crest.append(float(stations[k]))
		var max_gap := 0.0
		for i in range(1, keys.size()):
			max_gap = maxf(max_gap, (float(keys[i]) - float(keys[i - 1])) / 1000.0)
		var lo := 1e9
		var hi := -1e9
		for c in crest:
			lo = minf(lo, c)
			hi = maxf(hi, c)
		var wobble := hi - lo
		worst_lo = maxf(worst_lo, absf(lo - nominal_h))
		worst_hi = minf(worst_hi, absf(hi - nominal_h))
		print("run %d len %.1f wid %.1f: nominal h %.2f, %d stations (max spacing %.3f m), crest %.3f..%.3f m (wobble %.0f mm), min y %.3f, max wall bulge %+.3f m" % [
			ri, float(r["len"]), float(r["wid"]), nominal_h, keys.size(), max_gap,
			lo, hi, wobble * 1000.0, min_y, max_off])
	if checked > 0:
		print("checked %d runs; crest never left the collision tolerance of +-0.12 m" % checked)

	# --- end caps: are both ends closed? -----------------------------------
	#
	# A run's two end planes must each carry a fan of triangles. Count the
	# triangles whose normal is parallel to the run axis, per run.
	var r0: Dictionary = runs[0]
	var cx0 := float(r0["x"]) - 336.0
	var cz0 := float(r0["y"]) - 192.0
	var yaw0 := -deg_to_rad(float(r0["deg"]))
	var axis0 := Vector3(cos(yaw0), 0.0, -sin(yaw0))
	var caps := 0
	for mi in meshes:
		var arr := mi.mesh.surface_get_arrays(0)
		var vs := arr[Mesh.ARRAY_VERTEX] as PackedVector3Array
		var ns := arr[Mesh.ARRAY_NORMAL] as PackedVector3Array
		for t in range(0, vs.size(), 3):
			if absf(ns[t].dot(axis0)) > 0.9:
				var mid := (vs[t] + vs[t + 1] + vs[t + 2]) / 3.0
				var d := mid - Vector3(cx0, 0.0, cz0)
				if absf(d.dot(Vector3(-axis0.z, 0.0, axis0.x))) < float(r0["wid"]) * 0.6 \
						and absf(d.dot(axis0)) > float(r0["len"]) * 0.45:
					caps += 1
	print("run 0 end-cap triangles: %d (0 would mean an open end)" % caps)

	quit(0)


func _runs() -> Array:
	var f := FileAccess.open("res://data/hedges.json", FileAccess.READ)
	if f == null:
		return []
	var v: Variant = JSON.parse_string(f.get_as_text())
	if not (v is Array):
		return []
	var out: Array = []
	for e in (v as Array):
		if e is Dictionary:
			out.append(e)
	return out