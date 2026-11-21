extends SceneTree
## Samples the stitched art at known-blue spots (the lakes and the river) and at
## known-dry spots (streets, lawns, forest) to find a classifier that separates
## them cleanly. The result drives rebuild_water.gd.

func _initialize() -> void:
	var img := Image.load_from_file(
		ProjectSettings.globalize_path("res://assets/world/hawkins_world.png"))
	img.convert(Image.FORMAT_RGB8)
	var ww := 672.0
	var wd := 384.0
	# art pixel = (tile-metre x, tile-metre y) * 8
	var probes := [
		["lake_top_left", 30.0, 20.0], ["lake_top_left2", 45.0, 30.0],
		["river_top_right", 470.0, 10.0], ["river_top_right2", 560.0, 40.0],
		["lake_bottom_right", 600.0, 300.0], ["lake_bottom_right2", 620.0, 320.0],
		["street_centre", 330.0, 300.0], ["lawn", 250.0, 100.0],
		["forest", 120.0, 200.0], ["pd_area", 306.0, 251.0],
		["spawn_area", 232.0, 84.0], ["school", 540.0, 282.0],
	]
	for p in probes:
		var x := int(float(p[1]) * 8.0)
		var y := int(float(p[2]) * 8.0)
		var c := img.get_pixel(clampi(x, 0, img.get_width() - 1),
			clampi(y, 0, img.get_height() - 1))
		print("%-20s tm(%3.0f,%3.0f) rgb=%3d,%3d,%3d  b-r=%4d b-g=%4d" % [
			p[0], p[1], p[2], c.r8, c.g8, c.b8, c.b8 - c.r8, c.b8 - c.g8])

	# histogram of (b - r) and (b - g) over the whole art, to see the water mode
	var hbr := {}
	var hbg := {}
	for y in range(0, img.get_height(), 8):
		for x in range(0, img.get_width(), 8):
			var c := img.get_pixel(x, y)
			var k1 := int((c.b8 - c.r8) / 8)
			var k2 := int((c.b8 - c.g8) / 8)
			hbr[k1] = int(hbr.get(k1, 0)) + 1
			hbg[k2] = int(hbg.get(k2, 0)) + 1
	print("b-r histogram (bucket=8):")
	for k in hbr.keys():
		print("  %4d..%4d : %d" % [int(k) * 8, int(k) * 8 + 7, hbr[k]])
	print("b-g histogram (bucket=8):")
	for k in hbg.keys():
		print("  %4d..%4d : %d" % [int(k) * 8, int(k) * 8 + 7, hbg[k]])
	quit()