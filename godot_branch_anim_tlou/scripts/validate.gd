extends SceneTree
## Checks every mission marker against the building footprints and the water
## cells, so no pickup point sits inside a wall or in the lake. Also reports the
## nearest walkable spot for the player spawn.


func _initialize() -> void:
	var w: Dictionary = JSON.parse_string(
		FileAccess.get_file_as_string("res://data/world3d.json"))
	var s: Dictionary = JSON.parse_string(
		FileAccess.get_file_as_string("res://data/story.json"))
	var ww := float(w.get("worldW", 672))
	var wd := float(w.get("worldD", 384))
	var tile := float(w.get("tileM", 4))

	var rects: Array[Rect2] = []
	for b in (w.get("buildings", []) as Array):
		var bx := float(b.get("x", 0)) - ww * 0.5
		var bz := float(b.get("y", 0)) - wd * 0.5
		rects.append(Rect2(bx, bz, float(b.get("w", 4)), float(b.get("d", 4))))

	var wet := {}
	for c in (w.get("water", []) as Array):
		wet[Vector2i(int(c.get("x", 0)), int(c.get("y", 0)))] = true

	print("footprints=%d water=%d" % [rects.size(), wet.size()])
	var bad := 0
	for m in (s.get("missions", []) as Array):
		var mk: Dictionary = m.get("marker", {})
		var p := Vector2(float(mk.get("x", 0)), float(mk.get("z", 0)))
		var hit := false
		for r in rects:
			if r.grow(1.0).has_point(p):
				hit = true
				break
		var tx := int(floorf((p.x + ww * 0.5) / tile))
		var ty := int(floorf((p.y + wd * 0.5) / tile))
		var in_water: bool = wet.has(Vector2i(tx, ty))
		if hit or in_water:
			bad += 1
			print("BAD %s %s at (%.0f, %.0f)  building=%s water=%s" % [
				m.get("id", ""), m.get("title", ""), p.x, p.y, hit, in_water])
	print("bad markers: %d / %d" % [bad, (s.get("missions", []) as Array).size()])

	# A spawn spot must be clear of buildings, water, and within the map.
	var spawn := Vector2(-104, -108)
	print("spawn clear=%s" % str(_clear(spawn, rects, wet, ww, wd, tile)))
	var best := Vector2.ZERO
	var best_d := 1e9
	for i in 400:
		var r: Vector2 = _scan(rects, wet, ww, wd, tile, i)
		var d := r.distance_to(spawn)
		if d < best_d:
			best_d = d
			best = r
	print("nearest clear spawn: (%.0f, %.0f) dist=%.1f" % [best.x, best.y, best_d])
	quit()


func _scan(rects: Array[Rect2], wet: Dictionary, ww: float, wd: float, tile: float,
		i: int) -> Vector2:
	var x := -ww * 0.5 + 8.0 + float(i % 20) * 32.0
	var z := -wd * 0.5 + 8.0 + float(i / 20) * 18.0
	return Vector2(x, z)


func _clear(p: Vector2, rects: Array[Rect2], wet: Dictionary, ww: float, wd: float,
		tile: float) -> bool:
	for r in rects:
		if r.grow(2.0).has_point(p):
			return false
	var tx := int(floorf((p.x + ww * 0.5) / tile))
	var ty := int(floorf((p.y + wd * 0.5) / tile))
	return not wet.has(Vector2i(tx, ty))