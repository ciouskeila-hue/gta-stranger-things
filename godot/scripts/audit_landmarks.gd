extends SceneTree
## Audit probe: AABB-test the five hand-placed landmarks against every other
## building the placer actually placed.
##
## Reads the placer's own placement records (get_instances()), not the
## MultiMeshes: under --headless the dummy renderer stores no MultiMesh instance
## data, so every transform read back from a MultiMesh is the identity. Measured
## 2026-11-13 — a version of this probe that walked MultiMeshes reported 0/5
## landmarks found while all five were in fact placed correctly.
##
## Prints one line per landmark with its world AABB, nearest other building,
## every overlap found, the pairwise gaps between the five, and whether each
## instance spills past the lot LANDMARKS declares for it.

const PlacerScript := preload("res://scripts/building_placer.gd")


func _world_aabb(xf: Transform3D, box: AABB) -> AABB:
	var mn := Vector3(1e9, 1e9, 1e9)
	var mx := Vector3(-1e9, -1e9, -1e9)
	for k in 8:
		var w: Vector3 = xf * box.get_endpoint(k)
		mn = Vector3(minf(mn.x, w.x), minf(mn.y, w.y), minf(mn.z, w.z))
		mx = Vector3(maxf(mx.x, w.x), maxf(mx.y, w.y), maxf(mx.z, w.z))
	return AABB(mn, mx - mn)


func _xz_overlap(a: AABB, b: AABB) -> Vector2:
	return Vector2(
		minf(a.position.x + a.size.x, b.position.x + b.size.x) - maxf(a.position.x, b.position.x),
		minf(a.position.z + a.size.z, b.position.z + b.size.z) - maxf(a.position.z, b.position.z))


func _xz_gap(a: AABB, b: AABB) -> float:
	var gx: float = maxf(0.0, maxf(a.position.x, b.position.x) - minf(a.position.x + a.size.x, b.position.x + b.size.x))
	var gz: float = maxf(0.0, maxf(a.position.z, b.position.z) - minf(a.position.z + a.size.z, b.position.z + b.size.z))
	return sqrt(gx * gx + gz * gz)


func _initialize() -> void:
	var f := FileAccess.open("res://data/town.json", FileAccess.READ)
	var town: Dictionary = JSON.parse_string(f.get_as_text())
	f.close()
	var entries: Array = town.get("buildings", [])

	var p = PlacerScript.new()
	get_root().add_child(p)
	var wb_w := float(town.get("worldW", 672))
	var wb_d := float(town.get("worldD", 384))
	var cbx := func(x: float) -> float: return x - wb_w * 0.5
	var cbz := func(z: float) -> float: return z - wb_d * 0.5
	p.place(town, cbx, cbz)

	var recs: Array[Dictionary] = p.get_instances()
	var all: Array[Dictionary] = []
	for r in recs:
		var xf: Transform3D = r["transform"]
		var maabb: AABB = r["aabb"]
		all.append({
			"box": _world_aabb(xf, maabb),
			"path": String(r["path"]).get_file(),
			"landmark": bool(r["landmark"]),
		})

	var lm_total := 0
	var lm_found := 0
	for a in all:
		if bool(a["landmark"]):
			lm_total += 1
	print("town buildings: %d   landmarks placed: %d   total instances: %d" % [
		entries.size(), lm_total, all.size()])

	var marks: Array[Dictionary] = []
	for a in all:
		if bool(a["landmark"]):
			marks.append(a)

	var bad := 0
	var i_lm := 0
	for m in marks:
		var lm: Dictionary = PlacerScript.LANDMARKS[i_lm]
		i_lm += 1
		var box: AABB = m["box"]
		print("--- %s  lot (%d,%d) yaw=%d  ->  world AABB x %.2f..%.2f  z %.2f..%.2f  (%.2f x %.2f m, h %.2f) ---" % [
			String(lm.get("file", "")), int(lm.get("x", 0.0)), int(lm.get("y", 0.0)),
			int(lm.get("yaw", 0.0)),
			box.position.x, box.position.x + box.size.x,
			box.position.z, box.position.z + box.size.z,
			box.size.x, box.size.z, box.size.y])
		var hits := 0
		var nearest := 1e9
		var nearest_name := ""
		for a in all:
			if a == m:
				continue
			var ob: AABB = a["box"]
			var ov: Vector2 = _xz_overlap(box, ob)
			if ov.x > 0.01 and ov.y > 0.01:
				hits += 1
				print("    OVERLAP %s  %.2f x %.2f m" % [String(a["path"]), ov.x, ov.y])
			var g: float = _xz_gap(box, ob)
			if g < nearest:
				nearest = g
				nearest_name = String(a["path"])
		if hits == 0:
			print("    no overlap; nearest other building %.2f m (%s)" % [nearest, nearest_name])
		else:
			bad += 1
		lm_found += 1

	print("--- landmark pairs ---")
	for i in marks.size():
		for j in range(i + 1, marks.size()):
			var a: AABB = marks[i]["box"]
			var b: AABB = marks[j]["box"]
			var ov: Vector2 = _xz_overlap(a, b)
			var tag: String = String(marks[i]["path"]).get_basename() + " <-> " + String(marks[j]["path"]).get_basename()
			if ov.x > 0.01 and ov.y > 0.01:
				bad += 1
				print("  OVERLAP %s  %.2f x %.2f m" % [tag, ov.x, ov.y])
			else:
				print("  ok      %s  gap %.2f m" % [tag, _xz_gap(a, b)])

	print("--- parcel spill (placed AABB vs the LANDMARKS lot) ---")
	i_lm = 0
	for m in marks:
		var lm: Dictionary = PlacerScript.LANDMARKS[i_lm]
		i_lm += 1
		var box: AABB = m["box"]
		var ew := float(lm.get("w", 1.0))
		var ed := float(lm.get("d", 1.0))
		var ratio: float = maxf(box.size.x / ew, box.size.z / ed)
		print("  %-30s %.2f x %.2f m vs lot %.2f x %.2f  ratio %.2fx%s" % [
			String(lm.get("file", "")), box.size.x, box.size.z, ew, ed, ratio,
			"  SPILL" if ratio > 1.05 else ""])

	# Unconditional overlap sweep over the whole town, landmarks included. The
	# per-landmark pass above only catches pairs that involve a landmark.
	var all_hits := 0
	var worst := 0.0
	var worst_pair := ""
	for i in all.size():
		for j in range(i + 1, all.size()):
			var a: AABB = all[i]["box"]
			var b: AABB = all[j]["box"]
			var ov: Vector2 = _xz_overlap(a, b)
			if ov.x > 0.01 and ov.y > 0.01:
				all_hits += 1
				var area: float = ov.x * ov.y
				if area > worst:
					worst = area
					worst_pair = "%s <-> %s  %.1f x %.1f m" % [
						String(all[i]["path"]), String(all[j]["path"]), ov.x, ov.y]
	print("whole-town overlapping pairs: %d (worst %.1f m2 %s)" % [all_hits, worst, worst_pair])
	# Split the whole-town count: pairs the landmarks take part in versus pairs
	# that were already there. Only the first kind can be caused by this work.
	var with_lm := 0
	for i in all.size():
		for j in range(i + 1, all.size()):
			if not (bool(all[i]["landmark"]) or bool(all[j]["landmark"])):
				continue
			var ov: Vector2 = _xz_overlap(all[i]["box"], all[j]["box"])
			if ov.x > 0.01 and ov.y > 0.01:
				with_lm += 1
	print("  of which involving a landmark: %d   pre-existing (town.json only): %d" % [
		with_lm, all_hits - with_lm])

	print("LANDMARK AUDIT: %s  placed=%d/%d  overlapping landmark cases=%d" % [
		"PASS" if bad == 0 and lm_found == PlacerScript.LANDMARKS.size() else "FAIL",
		lm_found, PlacerScript.LANDMARKS.size(), bad])
	quit()