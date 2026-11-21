extends SceneTree
func _initialize() -> void:
	var img = Image.load_from_file("C:/Users/pc/Desktop/GTA_Overhaul_Verification_Screenshots/Nancy_Verify/nancy_crystal_eyes_portrait.png")
	# Search for dark pixels in the middle third of the image
	var min_lum = 1.0
	var min_pt = Vector2i.ZERO
	for y in range(400, 600, 2):
		for x in range(300, 750, 2):
			var c = img.get_pixel(x, y)
			var lum = c.r * 0.299 + c.g * 0.587 + c.b * 0.114
			if lum < min_lum:
				min_lum = lum
				min_pt = Vector2i(x, y)
	print("Darkest point in eye area: ", min_pt, " color: ", img.get_pixel(min_pt.x, min_pt.y))
	quit()