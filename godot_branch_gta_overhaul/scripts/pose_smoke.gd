extends SceneTree
## Minimal isolation of the pose sheet hang. Writes each step to a file with an
## explicit flush, because stdout is block-buffered when redirected.

const RigScript := preload("res://scripts/rig.gd")
var _log: FileAccess


func _mark(s: String) -> void:
	_log.store_line(s)
	_log.flush()


func _initialize() -> void:
	_log = FileAccess.open(ProjectSettings.globalize_path("res://smoke.log"), FileAccess.WRITE)
	_mark("A: viewport")
	var vp := SubViewport.new()
	vp.size = Vector2i(400, 520)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	_mark("B: camera+env")
	var cam := Camera3D.new()
	cam.fov = 30
	vp.add_child(cam)
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.26, 0.3, 0.34)
	env.environment = e
	vp.add_child(env)
	var key := DirectionalLight3D.new()
	key.rotation_degrees = Vector3(-38, 35, 0)
	vp.add_child(key)

	_mark("C: Rig.new()")
	var rig: Node3D = RigScript.new()
	_mark("D: rig.build")
	var ok: bool = rig.build("hopper")
	_mark("E: build -> %s, height %.2f" % [ok, rig.height])
	vp.add_child(rig)
	_mark("F: added")

	rig.animate(0.016, 0.0, false, "")
	_mark("G: animate done")

	cam.look_at_from_position(Vector3(3.4, 1.35, 0.2), Vector3(0, 1.05, 0), Vector3.UP)
	_mark("H: camera placed")
	for i in 3:
		await process_frame
	_mark("I: frames done")
	await RenderingServer.frame_post_draw
	_mark("J: post draw")
	var img := vp.get_texture().get_image()
	_mark("K: image %s" % (img != null))
	if img:
		img.save_png(ProjectSettings.globalize_path("res://shots/smoke.png"))
		_mark("L: saved")
	_mark("M: quit")
	quit()