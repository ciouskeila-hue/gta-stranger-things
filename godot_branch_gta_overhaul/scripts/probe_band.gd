extends SceneTree
## What is the red/white/blue band lying on the ground?
##
## In the blocks frame a striped band appears on the lawn at 20-35 m. It is not
## in the atlas at that location, so it has to be geometry: the water quads, the
## props MultiMesh, or the hedge rows. This hides each in turn from the same
## pose and writes one frame each, so the owner is identified by picture.
##
## Run windowed (Vulkan).

const OUT := "res://shots/band"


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
	p.global_position = Vector3(281.0, 0.2, -139.0)
	if p.rig:
		p.rig.global_position = p.global_position
		p.rig.rotation.y = -3.14 + PI
		p.rig.visible = false
	p.yaw = -3.14
	p.pitch = -0.02
	p.snap_camera()

	# Every MeshInstance3D under the world builder, grouped by name prefix.
	var meshes: Array[MeshInstance3D] = []
	var stack: Array[Node] = [main]
	while stack.size() > 0:
		var n: Node = stack.pop_back()
		if n is MeshInstance3D:
			meshes.append(n)
		for c in n.get_children():
			stack.append(c)
	var groups := {}
	for m in meshes:
		var key := m.name
		for probe_key in ["Water", "Props", "Hedge", "Ground", "Build", "Tree", "Side"]:
			if key.begins_with(probe_key) or key.contains(probe_key):
				groups[key] = m
				break
	print("mesh names: ", groups.keys())

	await _snap("0_all")
	for key in groups:
		var m: MeshInstance3D = groups[key]
		var was := m.visible
		m.visible = false
		await _snap("x_" + String(key))
		m.visible = was
	quit(0)


func _snap(tag: String) -> void:
	for i in 6:
		await process_frame
	await RenderingServer.frame_post_draw
	var img: Image = root.get_texture().get_image()
	img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
	print("SHOT %s" % tag)