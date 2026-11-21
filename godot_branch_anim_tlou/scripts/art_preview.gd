extends SceneTree
## Downscales the stitched ground art so it can be looked at directly.


func _initialize() -> void:
	var img := Image.load_from_file(
		ProjectSettings.globalize_path("res://assets/world/hawkins_world.png"))
	img.convert(Image.FORMAT_RGB8)
	img.resize(1680, 960, Image.INTERPOLATE_BILINEAR)
	img.save_png(ProjectSettings.globalize_path("res://shots/art_preview.png"))
	print("saved art preview %dx%d" % [img.get_width(), img.get_height()])
	quit()