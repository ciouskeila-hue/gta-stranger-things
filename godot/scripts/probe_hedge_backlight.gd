extends SceneTree
## How much light has to come through a hedge for it not to read as a hole?
##
## The left-hand hedge in the spawn frame is backlit: the sun travels towards
## -X/-Z and the wall we see faces away from it. Measured, that wall renders at
## (4,8,7) - essentially black - while the pavement beside it is at 0.404. Its
## own lit top is at 0.44. A hedge in that situation in a photograph is a dark
## green, not a void, because sunlight scatters through a metre of leaves.
##
## StandardMaterial3D's backlight term exists for exactly this and is already
## on at (0.30,0.34,0.26); this sweeps it up until the wall measures like a
## shaded hedge, so the shipped value is picked from a number, not a guess.
##
## Run windowed (Vulkan).

const OUT := "res://shots/hedge"
const BAND := Rect2i(60, 520, 400, 60)


func _mean(img: Image, r: Rect2i) -> float:
	var acc := 0.0
	var n := 0
	for y in range(r.position.y, r.position.y + r.size.y, 2):
		for x in range(r.position.x, r.position.x + r.size.x, 2):
			var c := img.get_pixel(x, y)
			acc += c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
			n += 1
	return acc / float(max(n, 1))


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	for i in 70:
		await process_frame
	var hud := main.get("hud") as CanvasLayer
	if hud:
		hud.visible = false
	var p: Player = main.get("player") as Player
	p.global_position = Vector3(-223.0, 0.2, 101.0)
	if p.rig:
		p.rig.global_position = p.global_position
		p.rig.rotation.y = PI
		p.rig.visible = false
	p.yaw = 0.0
	p.pitch = -0.02
	p.snap_camera()

	var mats: Array[StandardMaterial3D] = []
	var stack: Array[Node] = [main]
	while stack.size() > 0:
		var n: Node = stack.pop_back()
		if n is MeshInstance3D and String((n as Node).name).begins_with("Hedge"):
			var mi := n as MeshInstance3D
			var m := mi.material_override as StandardMaterial3D
			if m and not mats.has(m):
				mats.append(m)
		for c in n.get_children():
			stack.append(c)
	print("distinct hedge materials: %d" % mats.size())

	for v in [[0.30, 0.34, 0.26], [0.60, 0.68, 0.52], [0.90, 1.00, 0.78],
			[1.20, 1.30, 1.00], [1.60, 1.70, 1.30]]:
		var col := Color(v[0], v[1], v[2])
		for m in mats:
			m.backlight = col
		for i in 8:
			await process_frame
		await RenderingServer.frame_post_draw
		var img: Image = root.get_texture().get_image()
		img.save_png(ProjectSettings.globalize_path(
				OUT.path_join("bl_%03d.png" % int(float(v[0]) * 100))))
		print("backlight %s  band %.3f" % [str(v), _mean(img, BAND)])
	quit(0)