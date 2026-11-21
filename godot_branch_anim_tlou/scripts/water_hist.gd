extends SceneTree
## Where is all this water? Reports the water coverage in 32 m blocks across the
## map, and the coverage within 40 m of the police station, to explain the lake
## that appeared around the PD scenes in the screenshot.

func _initialize() -> void:
	var w: Dictionary = JSON.parse_string(
		FileAccess.get_file_as_string("res://data/world3d.json"))
	var ww := float(w.get("worldW", 672))
	var wd := float(w.get("worldD", 384))
	var cells: Array = w.get("water", [])

	# 32 m histogram in tile-metre space
	var hist := {}
	for c in cells:
		var cx := float(c.get("x", 0))
		var cy := float(c.get("y", 0))
		var cs := float(c.get("c", 4))
		var bx := int(cx / 32.0)
		var by := int(cy / 32.0)
		hist[Vector2i(bx, by)] = float(hist.get(Vector2i(bx, by), 0.0)) + cs * cs

	var keys: Array = hist.keys()
	keys.sort_custom(func(a, b): return float(hist[a]) > float(hist[b]))
	print("densest 32m blocks (m2 of water):")
	for i in mini(12, keys.size()):
		var k: Vector2i = keys[i]
		print("  block (%d,%d) tile-m (%d..%d, %d..%d) area=%.0f / 1024" % [
			k.x, k.y, k.x * 32, k.x * 32 + 32, k.y * 32, k.y * 32 + 32, float(hist[k])])

	# coverage near the PD, scene (-30, 60) == tile-metres (306, 252)
	var near := 0.0
	for c in cells:
		var cx := float(c.get("x", 0)) + 2.0
		var cy := float(c.get("y", 0)) + 2.0
		if Vector2(cx - 306.0, cy - 252.0).length() < 45.0:
			near += float(c.get("c", 4)) * float(c.get("c", 4))
	print("water within 45 m of PD: %.0f m2" % near)

	# and near the spawn
	var spawn_t := Vector2(-104 + ww * 0.5, -108 + wd * 0.5)
	var near2 := 0.0
	for c in cells:
		var cx := float(c.get("x", 0)) + 2.0
		var cy := float(c.get("y", 0)) + 2.0
		if Vector2(cx, cy).distance_to(spawn_t) < 45.0:
			near2 += float(c.get("c", 4)) * float(c.get("c", 4))
	print("water within 45 m of spawn: %.0f m2" % near2)
	quit()