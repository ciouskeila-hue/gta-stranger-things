extends SceneTree
## Are the dark streaks on the road geometry at all?
##
## probe_ground_blobs.gd eliminated every material term of the ground shader
## (micro albedo, micro bump, detail bands, base normal, roughness, specular),
## the sun's shadow, SSAO/SSIL and sky reflection - the streaks survived all of
## them. Only fog changed the coarse variation (blob 0.180 -> 0.140), and the
## streaks themselves did not go.
##
## So the next question is whether they belong to the ground at all. This hides
## every node except the ground and the camera: if the streaks are still there
## they are in the ground's own shading, and if they vanish they are some other
## object - a decal quad, a puddle card - lying a centimetre above the tarmac.
##
## Run windowed (Vulkan).

const OUT := "res://shots/blobs"
const POSE := Vector3(-91.0, 0.2, -107.0)
const YAW := 1.57


func _blobiness(img: Image) -> float:
	var vals := PackedFloat32Array()
	for y in range(0, img.get_height(), 16):
		var acc := 0.0
		var n := 0
		for x in range(0, img.get_width(), 16):
			var c := img.get_pixel(x, y)
			acc += c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
			n += 1
		vals.append(acc / float(max(n, 1)))
	var m := 0.0
	for v in vals:
		m += v
	m /= float(max(vals.size(), 1))
	var s := 0.0
	for v in vals:
		s += (v - m) * (v - m)
	return sqrt(s / float(max(vals.size(), 1)))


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
	p.global_position = POSE
	if p.rig:
		p.rig.global_position = p.global_position
		p.rig.rotation.y = YAW + PI
		p.rig.visible = false
	p.yaw = YAW
	p.pitch = -0.02
	p.snap_camera()

	# What is actually within 40 m of the camera, by node?
	var near: Dictionary = {}
	var stack: Array[Node] = [main]
	while stack.size() > 0:
		var n: Node = stack.pop_back()
		if n is Node3D and n != p and n != p.rig:
			var d: float = (n as Node3D).global_position.distance_to(POSE)
			if d < 40.0:
				var k := n.get_class() + "/" + String(n.name)
				near[k] = int(near.get(k, 0)) + 1
		for c in n.get_children():
			stack.append(c)
	var keys := near.keys()
	keys.sort()
	for k in keys:
		if int(near[k]) > 2:
			print("near %-40s %d" % [k, near[k]])

	await _snap("S0_all")

	# Hide everything but the ground and the camera rig.
	var ground: MeshInstance3D = main.find_child("Ground", true, false) as MeshInstance3D
	print("ground node: %s" % ground.name)
	var hidden := 0
	for c in main.get_children():
		if c == ground or c is Camera3D:
			continue
		if c is Node3D and (c as Node3D).visible:
			(c as Node3D).visible = false
			hidden += 1
	print("hid %d top-level nodes" % hidden)
	await _snap("S1_ground_only")
	quit(0)


func _snap(tag: String) -> void:
	for i in 8:
		await process_frame
	await RenderingServer.frame_post_draw
	var img: Image = root.get_texture().get_image()
	img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
	print("%-16s blob %.3f" % [tag, _blobiness(img)])
