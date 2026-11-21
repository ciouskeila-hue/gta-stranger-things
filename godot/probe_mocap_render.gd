extends SceneTree
## Renders the same character twice — procedural animation, then the same bones
## under a downloaded clip — as side-by-side PNGs. Numbers said the bones move;
## this is what answers whether they move in a way that looks like a person.
##
##   & $g --path <proj> -s probe_mocap_render.gd      (windowed: needs a render)
##
## Writes res://shots/mocap/a_proc.png and b_clip.png at 480x640.

const OUT := "res://shots/mocap"


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	get_root().size = Vector2i(480, 640)
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)

	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.10, 0.11, 0.13)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.55, 0.60, 0.68)
	e.ambient_light_energy = 1.4
	env.environment = e
	get_root().add_child(env)

	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-42, 38, 0)
	sun.light_energy = 1.6
	get_root().add_child(sun)

	var rig := Rig.new()
	get_root().add_child(rig)
	if not rig.build("hopper", null):
		print("FAIL rig")
		quit()
		return

	var cam := Camera3D.new()
	cam.fov = 34.0
	get_root().add_child(cam)
	# In the tree first: `look_at` on a node with no parent is rejected outright
	# and the camera then sits at the origin looking down -Z, which rendered a
	# featureless dark frame.
	cam.look_at_from_position(Vector3(0.0, 1.15, 3.4), Vector3(0.0, 0.95, 0.0))

	# Procedural: a standing idle for 1.2 s.
	var t := 0.0
	while t < 1.2:
		rig.animate(1.0 / 60.0, 0.0, false, "")
		t += 1.0 / 60.0
		await process_frame
	for i in 6:
		await RenderingServer.frame_post_draw
	_save("a_proc.png")

	# Clip: same rig, same camera, jogging.
	if not rig.play_action("jog", 1.0):
		print("FAIL play_action")
		quit()
		return
	rig._mc_want_blend = 1.0
	rig._mc_blend = 1.0
	t = 0.0
	while t < 0.55:
		rig.animate(1.0 / 60.0, 0.0, false, "")
		t += 1.0 / 60.0
		await process_frame
	for i in 6:
		await RenderingServer.frame_post_draw
	_save("b_clip.png")
	print("WROTE %s/a_proc.png b_clip.png" % OUT)
	quit()


func _save(name: String) -> void:
	var img := get_root().get_texture().get_image()
	img.save_png(OUT.path_join(name))