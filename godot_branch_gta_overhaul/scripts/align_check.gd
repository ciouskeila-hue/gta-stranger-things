extends SceneTree
## Is the water mesh aligned with the ground art? The screenshot showed the cast
## of the police-station scenes standing in water, so this samples the stitched
## map image at every water cell under both possible Z orientations and reports
## which one actually corresponds to blue pixels.

func _initialize() -> void:
	var w: Dictionary = JSON.parse_string(
		FileAccess.get_file_as_string("res://data/world3d.json"))
	var ww := float(w.get("worldW", 672))
	var wd := float(w.get("worldD", 384))
	var img := Image.load_from_file(
		ProjectSettings.globalize_path("res://assets/world/hawkins_world.png"))
	if img == null:
		print("no image")
		quit()
		return
	img.convert(Image.FORMAT_RGB8)
	var pw := img.get_width()
	var ph := img.get_height()
	print("tex %dx%d  ppm=%.1f,%.1f" % [pw, ph, pw / ww, ph / wd])

	var cells: Array = w.get("water", [])
	var hits_direct := 0
	var hits_flip := 0
	var hits_flipx := 0
	var n := 0
	for c in cells:
		if n % 7 != 0:
			n += 1
			continue
		n += 1
		var cx := float(c.get("x", 0)) + float(c.get("c", 4)) * 0.5
		var cy := float(c.get("y", 0)) + float(c.get("c", 4)) * 0.5
		if _blue(img, cx / ww * pw, cy / wd * ph):
			hits_direct += 1
		if _blue(img, cx / ww * pw, (1.0 - cy / wd) * ph):
			hits_flip += 1
		if _blue(img, (1.0 - cx / ww) * pw, cy / wd * ph):
			hits_flipx += 1
	var total := 0
	for c in cells:
		total += 1
	print("sampled %d cells: direct=%d  z-flipped=%d  x-flipped=%d" % [
		total / 7 + 1, hits_direct, hits_flip, hits_flipx])

	# Also sample the police station marker and a couple of known-dry markers.
	for probe in [[-30.0, 60.0, "PD"], [-67.0, -113.0, "Byers"], [0.0, 0.0, "centre"]]:
		var sx := float(probe[0])
		var sy := float(probe[1])
		var u := (sx + ww * 0.5) / ww * pw
		var v := (sy + wd * 0.5) / wd * ph
		var col := img.get_pixel(int(clampf(u, 0, pw - 1)), int(clampf(v, 0, ph - 1)))
		print("%s scene(%.0f,%.0f) -> tex(%d,%d) rgb=%d,%d,%d blue=%s" % [
			probe[2], sx, sy, int(u), int(v), col.r8, col.g8, col.b8,
			_blue(img, u, v)])
	quit()


func _blue(img: Image, u: float, v: float) -> bool:
	var x := int(clampf(u, 0, img.get_width() - 1))
	var y := int(clampf(v, 0, img.get_height() - 1))
	var c := img.get_pixel(x, y)
	return c.b8 > c.r8 + 18 and c.b8 > 70