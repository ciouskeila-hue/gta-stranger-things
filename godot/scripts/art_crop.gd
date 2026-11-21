extends SceneTree
## Crops the art around the spawn road and scales it up 3x, to see whether the
## purple ellipses in the 3D view are painted into the ground texture or come
## from geometry.

const OUT := "res://shots/art_crop.png"


func _initialize() -> void:
	var img := Image.load_from_file(
		ProjectSettings.globalize_path("res://assets/world/hawkins_world.png"))
	img.convert(Image.FORMAT_RGB8)
	# scene (-60, 40) -> tile-metres (276, 232) -> art px (2208, 1856)
	var region := Rect2i(1808, 1556, 800, 600)
	region = region.intersection(Rect2i(0, 0, img.get_width(), img.get_height()))
	var crop := img.get_region(region)
	crop.resize(crop.get_width() * 2, crop.get_height() * 2, Image.INTERPOLATE_NEAREST)
	crop.save_png(ProjectSettings.globalize_path(OUT))
	print("saved %s %dx%d from %s" % [OUT, crop.get_width(), crop.get_height(), str(region)])
	quit()