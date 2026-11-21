extends SceneTree
## Render the hedge runs that my overlap check flagged as hardest — the two with
## 9/9 sample points inside a building footprint — so "the hedge is in a
## building" can be confirmed or dismissed by looking, not by trusting a bbox.
##
## Footprints in world_builder are bounding boxes on purpose (the minimap wants
## them), so an L-shaped building's bbox covers its own courtyard: a hedge in
## that courtyard reports as an overlap while being visibly correct. These two
## shots separate the two cases.

const OUT := "res://shots/hedges"
const TARGETS := [Vector2(349.9, 36.7), Vector2(88.9, 265.8)]


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	for i in 70:
		await process_frame
	var hud := main.get("hud") as CanvasLayer
	if hud:
		hud.visible = false
	var ground := main.find_child("Ground", true, false) as MeshInstance3D
	if ground:
		var plain := StandardMaterial3D.new()
		plain.albedo_texture = load("res://assets/world/hawkins_world.png")
		plain.roughness = 0.97
		ground.material_override = plain

	for i in TARGETS.size():
		var t: Vector2 = TARGETS[i]
		var cx := t.x - 336.0
		var cz := t.y - 192.0
		var cam := Camera3D.new()
		cam.fov = 55.0
		cam.far = 2000.0
		root.add_child(cam)
		cam.current = true
		# Straight down from 26 m. The 3/4 view put the camera INSIDE a
		# neighbouring building — the flagged area is densely built — which
		# showed only interior walls. From above, a hedge either lies on the
		# roof colour of a building or on open ground, and that is the question.
		cam.global_position = Vector3(cx, 14.0, cz + 11.0)
		cam.look_at(Vector3(cx, 0.6, cz), Vector3.UP)
		for f in 8:
			await process_frame
		await RenderingServer.frame_post_draw
		var img: Image = root.get_texture().get_image()
		img.save_png(ProjectSettings.globalize_path(
			OUT.path_join("p_overlap_%d.png" % i)))
		print("SHOT p_overlap_%d at town %s" % [i, str(t)])
		cam.queue_free()

	print("DONE")
	quit(0)
