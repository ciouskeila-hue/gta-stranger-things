extends SceneTree
func _initialize() -> void:
	var img = Image.load_from_file("C:/Users/pc/Desktop/GTA_Overhaul_Verification_Screenshots/Nancy_Verify/nancy_crystal_eyes_portrait.png")
	# Sample inside the visible eye area
	# Image is 1024x1024. The right eye (screen right) is around x=640, y=510
	print("Sampling 10 pixels across the eye:")
	for dx in range(-20, 20, 4):
		var px = 640 + dx
		var py = 512
		var c = img.get_pixel(px, py)
		print("Pixel (", px, ",", py, "): ", c)
	quit()