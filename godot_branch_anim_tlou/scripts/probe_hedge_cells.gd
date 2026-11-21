extends SceneTree
## Are the hedge runs really inside buildings, or only inside their bounding
## boxes?
##
## world_builder keeps `footprints` as bounding boxes on purpose (the minimap
## wants them), so an L-shaped or courtyard building's bbox covers ground its
## walls do not. The live occupancy is town.json's `cells`: 1 m squares that the
## builder turns into walls and collision. A run whose centre lies on a CELL is
## genuinely inside a building; one that only lies inside the bbox is in the
## courtyard and is correct.
##
## Prints a per-run verdict and an overall count. No rendering: this is a
## measurement, and it runs in a headless second.

const HEDGES := "res://data/hedges.json"
const TOWN := "res://data/town.json"


func _initialize() -> void:
	var runs: Array = _load_array(HEDGES)
	var town: Dictionary = _load_dict(TOWN)
	var entries: Array = town.get("buildings", [])
	print("runs %d, buildings %d" % [runs.size(), entries.size()])

	# Occupied 1 m cells in TOWN metres (the same space hedges.json uses).
	#
	# town.json's building schema is {x, y, w, d, rows}, where each row is ONE
	# solid x-run written [y, x0, x1] with BOTH x ends INCLUSIVE — exactly what
	# _build_buildings turns into cells. A hit here is a real wall.
	var occ := {}
	for e in entries:
		if not (e is Dictionary):
			continue
		var bx := float(e.get("x", 0))
		var by := float(e.get("y", 0))
		var rows: Array = e.get("rows", [])
		for rr in rows:
			if not (rr is Array) or (rr as Array).size() < 3:
				continue
			var ry := int(rr[0])
			var c0 := int(rr[1])
			var c1 := int(rr[2])
			for xx in range(int(bx) + c0, int(bx) + c1 + 1):
				occ[Vector2i(xx, int(by) + ry)] = true
	print("occupied 1 m cells: %d" % occ.size())

	var inside := 0
	var bboxonly := 0
	var clean := 0
	for r in runs:
		var cx := float(r["x"])
		var cy := float(r["y"])
		var a := deg_to_rad(float(r["deg"]))
		var dx := cos(a)
		var dy := sin(a)
		var hl := float(r["len"]) * 0.5
		var hw := float(r["wid"]) * 0.5
		var on_cell := 0
		var samples := 0
		for t in [-1.0, -0.5, 0.0, 0.5, 1.0]:
			for s in [-1.0, 0.0, 1.0]:
				var px := cx + dx * hl * float(t) - dy * hw * float(s)
				var py := cy + dy * hl * float(t) + dx * hw * float(s)
				samples += 1
				if occ.has(Vector2i(floori(px), floori(py))):
					on_cell += 1
		var verdict := "clean"
		if on_cell > samples / 2:
			verdict = "INSIDE BUILDING"
			inside += 1
		elif on_cell > 0:
			verdict = "grazes a wall (%d/%d)" % [on_cell, samples]
			bboxonly += 1
		else:
			clean += 1
		print("  town (%.1f,%.1f) len %.1f wid %.1f  %s" % [
			cx, cy, float(r["len"]), float(r["wid"]), verdict])

	print("SUMMARY: %d inside a building, %d grazing a wall, %d clean, of %d runs" % [
		inside, bboxonly, clean, runs.size()])
	quit(0)


func _load_array(p: String) -> Array:
	var f := FileAccess.open(p, FileAccess.READ)
	if f == null:
		return []
	var v: Variant = JSON.parse_string(f.get_as_text())
	if v is Array:
		return v
	return []


func _load_dict(p: String) -> Dictionary:
	var f := FileAccess.open(p, FileAccess.READ)
	if f == null:
		return {}
	var v: Variant = JSON.parse_string(f.get_as_text())
	if v is Dictionary:
		return v
	return {}