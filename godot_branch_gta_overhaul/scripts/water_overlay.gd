extends SceneTree
## Paints the water cell list in translucent red over the stitched ground art and
## saves the result. If the red patches sit on the art's painted water, the data
## and the mesh agree; if they sit on dry grass, the mesh is wrong.

const OUT := "res://shots/water_overlay.png"


func _initialize() -> void:
	var w: Dictionary = JSON.parse_string(
		FileAccess.get_file_as_string("res://data/world3d.json"))
	var ww := float(w.get("worldW", 672))
	var wd := float(w.get("worldD", 384))
	var img := Image.load_from_file(
		ProjectSettings.globalize_path("res://assets/world/hawkins_world.png"))
	img.convert(Image.FORMAT_RGB8)
	var s := 4.0   # downscale to keep the output small
	var ow := int(img.get_width() / s)
	var oh := int(img.get_height() / s)
	img.resize(ow, oh, Image.INTERPOLATE_BILINEAR)

	for c in (w.get("water", []) as Array):
		var cx := float(c.get("x", 0))
		var cy := float(c.get("y", 0))
		var cs := float(c.get("c", 4))
		var x0 := int(cx / ww * ow)
		var x1 := int((cx + cs) / ww * ow)
		var y0 := int(cy / wd * oh)
		var y1 := int((cy + cs) / wd * oh)
		for y in range(maxi(0, y0), mini(oh, maxi(y0 + 1, y1))):
			for x in range(maxi(0, x0), mini(ow, maxi(x0 + 1, x1))):
				var p := img.get_pixel(x, y)
				img.set_pixel(x, y, Color(p.r * 0.35 + 0.65, p.g * 0.25, p.b * 0.25))

	# Mark the spawn and the police station.
	for probe in [[-104.0, -108.0, Color(0, 1, 0)], [-30.0, 59.0, Color(1, 1, 0)]]:
		var px := int((float(probe[0]) + ww * 0.5) / ww * ow)
		var py := int((float(probe[1]) + wd * 0.5) / wd * oh)
		for dy in range(-4, 5):
			for dx in range(-4, 5):
				if absi(dx) + absi(dy) < 4:
					var qx := clampi(px + dx, 0, ow - 1)
					var qy := clampi(py + dy, 0, oh - 1)
					img.set_pixel(qx, qy, probe[2])

	img.save_png(ProjectSettings.globalize_path(OUT))
	print("saved %s  %dx%d" % [OUT, ow, oh])
	quit()