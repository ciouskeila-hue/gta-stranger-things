extends SceneTree

var frame_count: int = 0
const MAX_FRAMES: int = 120
var vp: Viewport
var showcase_node: Node

func _initialize() -> void:
	print("Recording runner initialized")
	var showcase_scene = load("res://scenes/nancy_boutique_showcase.tscn") as PackedScene
	showcase_node = showcase_scene.instantiate()
	root.add_child(showcase_node)

func _process(delta: float) -> bool:
	frame_count += 1
	if frame_count % 15 == 0:
		print("Recorded frame: ", frame_count, "/", MAX_FRAMES)
		var img = root.get_texture().get_image()
		if img:
			var save_path = "C:/Users/pc/Desktop/GTA_Overhaul_Verification_Screenshots/Nancy_Movie_Frames/frame_%03d.png" % frame_count
			img.save_png(save_path)
	if frame_count >= MAX_FRAMES:
		print("FINISHED RECORDING ALL FRAMES")
		quit(0)
		return true
	return false