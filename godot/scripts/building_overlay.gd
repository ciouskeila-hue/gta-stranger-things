extends SceneTree
## Paints the building footprints in translucent magenta over the stitched art,
## the same test the water list failed. If the blocks sit on the drawn roofs the
## extrusion is aligned; if they sit on lawns, the building coordinates and the
## art are in different spaces.


func _initialize() -> void:
	var w: Dictionary = JSON.parse_string(
		FileAccess.get_file_as_string("res://data/world3d.json"))
	var ww := float(w.get("worldW", 672))
	var wd := float(w.get("worldD", 384))
	var img := Image.load_from_file(
		ProjectSettings.globalize_path("res://assets/world/hawkins_world.png"))
	img.convert(Image.FORMAT_RGB8)
	img.resize(1344, 768, Image.INTERPOLATE_BILINEAR)
	var ow := img.get_width()
	var oh := img.get_height()

	var hit := 0
	var n := 0
	for b in (w.get("buildings", []) as Array):
		var x0 := float(b.get("x", 0))
		var y0 := float(b.get("y", 0))
		var bw := float(b.get("w", 4))
		var bd := float(b.get("d", 4))
		var px0 := int(x0 / ww * ow)
		var px1 := int((x0 + bw) / ww * ow)
		var py0 := int(y0 / wd * oh)
		var py1 := int((y0 + bd) / wd * oh)
		n += 1
		for y in range(py0, mini(oh, py1)):
			for x in range(px0, mini(ow, px1)):
				var p := img.get_pixel(x, y)
				img.set_pixel(x, y, Color(p.r * 0.3 + 0.7, p.g * 0.3, p.b * 0.3 + 0.6))

	img.save_png(ProjectSettings.globalize_path("res://shots/building_overlay.png"))
	print("saved overlay with %d buildings" % n)
	quit()