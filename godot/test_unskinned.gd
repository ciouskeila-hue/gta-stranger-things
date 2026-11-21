extends SceneTree

var frame_count = 0

func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	root.add_child(inst)

	var skel = inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	for c in skel.get_children():
		if c is MeshInstance3D:
			c.skeleton = NodePath("")
			c.skin = null

	var cam = Camera3D.new()
	cam.position = Vector3(0.0, 1.0, 2.0)
	cam.look_at(Vector3(0.0, 0.9, 0.0), Vector3.UP)
	root.add_child(cam)
	cam.current = true

	var light = DirectionalLight3D.new()
	light.position = Vector3(1.0, 2.0, 2.0)
	light.look_at(Vector3.ZERO, Vector3.UP)
	root.add_child(light)

func _process(delta: float) -> bool:
	frame_count += 1
	if frame_count >= 5:
		var img = root.get_texture().get_image()
		if img:
			img.save_png("C:/Users/pc/Desktop/GTA_Overhaul_Verification_Screenshots/Nancy_Movie_Frames/test_unskinned.png")
			print("Saved test_unskinned.png")
		quit(0)
		return true
	return false
