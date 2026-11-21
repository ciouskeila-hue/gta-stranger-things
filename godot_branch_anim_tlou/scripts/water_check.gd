extends SceneTree
## Water occupancy analysis: the water array is in metres with a per-cell size
## c, so checking it against tile indices (as validate.gd first did) was wrong.
## This reports, for each mission marker and the spawn, whether it is standing in
## water, and how much of the map the water covers overall.


func _initialize() -> void:
	var w: Dictionary = JSON.parse_string(
		FileAccess.get_file_as_string("res://data/world3d.json"))
	var s: Dictionary = JSON.parse_string(
		FileAccess.get_file_as_string("res://data/story.json"))
	var ww := float(w.get("worldW", 672))
	var wd := float(w.get("worldD", 384))

	var cells: Array = w.get("water", [])
	var area := 0.0
	var minx := 1e9
	var maxx := -1e9
	var miny := 1e9
	var maxy := -1e9
	for c in cells:
		var cx := float(c.get("x", 0))
		var cy := float(c.get("y", 0))
		var cs := float(c.get("c", 4))
		area += cs * cs
		minx = minf(minx, cx)
		maxx = maxf(maxx, cx + cs)
		miny = minf(miny, cy)
		maxy = maxf(maxy, cy + cs)
	print("water cells=%d area=%.0f m2 (%.1f%% of map) bbox x[%.0f..%.0f] y[%.0f..%.0f]" % [
		cells.size(), area, 100.0 * area / (ww * wd), minx, maxx, miny, maxy])

	# grid index so lookups are cheap: 4 m buckets
	var grid := {}
	for c in cells:
		var cx := float(c.get("x", 0))
		var cy := float(c.get("y", 0))
		var cs := float(c.get("c", 4))
		grid[Vector2i(int(floorf(cx / 4.0)), int(floorf(cy / 4.0)))] = true
		if cs > 4.0:
			print("  cell larger than tile: %.0f,%.0f c=%.0f" % [cx, cy, cs])

	var wet_markers := 0
	for m in (s.get("missions", []) as Array):
		var mk: Dictionary = m.get("marker", {})
		var sx := float(mk.get("x", 0)) + ww * 0.5
		var sy := float(mk.get("z", 0)) + wd * 0.5
		if grid.has(Vector2i(int(floorf(sx / 4.0)), int(floorf(sy / 4.0)))):
			wet_markers += 1
			print("WET MARKER %s %s at scene(%.0f,%.0f) tile(%.0f,%.0f)" % [
				m.get("id", ""), m.get("title", ""),
				float(mk.get("x", 0)), float(mk.get("z", 0)), sx, sy])
	print("markers in water: %d" % wet_markers)

	var spawn := Vector2(-104 + ww * 0.5, -108 + wd * 0.5)
	print("spawn tile=(%.0f,%.0f) wet=%s" % [spawn.x, spawn.y,
		grid.has(Vector2i(int(floorf(spawn.x / 4.0)), int(floorf(spawn.y / 4.0))))])
	quit()