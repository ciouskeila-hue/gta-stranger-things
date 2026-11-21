extends SceneTree
## Builds a coarse water mask from the ground art and compares it against the
## water cell list under four candidate orientations. Whichever orientation
## agrees with the art is the one the water mesh must use.

const BLOCK := 8.0   # metres per mask cell


func _initialize() -> void:
	var w: Dictionary = JSON.parse_string(
		FileAccess.get_file_as_string("res://data/world3d.json"))
	var ww := float(w.get("worldW", 672))
	var wd := float(w.get("worldD", 384))
	var img := Image.load_from_file(
		ProjectSettings.globalize_path("res://assets/world/hawkins_world.png"))
	img.convert(Image.FORMAT_RGB8)
	var pw := float(img.get_width())
	var ph := float(img.get_height())

	var cols := int(ww / BLOCK)
	var rows := int(wd / BLOCK)
	var art := PackedByteArray()
	art.resize(cols * rows)
	var art_count := 0
	for r in rows:
		for c in cols:
			# sample the centre of the block in art space, direct orientation:
			# scene x -> u, scene z (tile y) -> v
			var u := ((c + 0.5) * BLOCK) / ww * pw
			var v := ((r + 0.5) * BLOCK) / wd * ph
			var px := img.get_pixel(int(u), int(v))
			if _is_water(px):
				art[r * cols + c] = 1
				art_count += 1
	print("art water blocks: %d / %d (%.1f%%)" % [art_count, cols * rows,
		100.0 * art_count / (cols * rows)])

	var cells: Array = w.get("water", [])
	for variant in ["direct", "flipZ", "flipX", "flipBoth"]:
		var grid := PackedByteArray()
		grid.resize(cols * rows)
		for c in cells:
			var cx := float(c.get("x", 0)) + float(c.get("c", 4)) * 0.5
			var cy := float(c.get("y", 0)) + float(c.get("c", 4)) * 0.5
			var ux := cx
			var uy := cy
			if variant == "flipZ" or variant == "flipBoth":
				uy = wd - uy
			if variant == "flipX" or variant == "flipBoth":
				ux = ww - ux
			var gx := int((ux) / BLOCK)
			var gy := int((uy) / BLOCK)
			if gx >= 0 and gx < cols and gy >= 0 and gy < rows:
				grid[gy * cols + gx] = 1
		var both := 0
		var either := 0
		var only_art := 0
		var only_data := 0
		for i in cols * rows:
			var a := art[i] == 1
			var d := grid[i] == 1
			if a and d:
				both += 1
			elif a:
				only_art += 1
			elif d:
				only_data += 1
			if a or d:
				either += 1
		print("%-9s agree=%.1f%%  both=%d onlyArt=%d onlyData=%d" % [
			variant, 100.0 * both / maxf(1.0, either), both, only_art, only_data])

	# Where is the PD block in the data, and what does the art say there?
	var pdx := -30.0 + ww * 0.5
	var pdz := 59.0 + wd * 0.5
	print("PD tile-m (%.0f,%.0f) artBlock=(%d,%d) artWater=%s" % [
		pdx, pdz, int(pdx / BLOCK), int(pdz / BLOCK),
		art[int(pdz / BLOCK) * cols + int(pdx / BLOCK)] == 1])
	quit()


func _is_water(c: Color) -> bool:
	# The art's water is a saturated blue-teal; grass is green, roads grey.
	return c.b > c.g + 0.06 and c.b > 0.32