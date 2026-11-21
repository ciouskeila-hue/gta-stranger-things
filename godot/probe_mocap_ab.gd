extends SceneTree
## Render the same character in the real game scene with the mocap layer ON and
## OFF. The procedural arm solve gives hands near the hips (verified in a bare rig);
## the game renders them horizontal. The only thing the game adds is
## `play_action("idle")`, whose clip is written as a full-weight global override —
## so if this A/B shows the arms dropping when the layer is stopped, the clip is
## the cause and its arms are a T-pose.
##
##   & $g --path <proj> -s probe_mocap_ab.gd hopper

const DT := 1.0 / 60.0
const OUT := "res://shots/mocapab"

var _who := "hopper"


func _initialize() -> void:
	if OS.get_cmdline_user_args().size() > 0:
		_who = String(OS.get_cmdline_user_args()[0])
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(420, 640)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	var main: Node3D = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	vp.add_child(main)
	for i in 40:
		await process_frame
	main.call("freeze_quality", 0.9, 2)
	main.set_process(false)
	var hud = main.get("hud")
	if hud != null:
		hud.visible = false
	var combat = main.get("combat")
	if combat != null:
		combat.set("weapon", null)
	if String(main.player.rig.rig_id) != _who:
		main.call("_swap_hero", _who)
		for i in 12:
			await process_frame
	if combat != null:
		combat.set("weapon", null)
	var rig: Node3D = main.player.rig
	var cam: Camera3D = main.get("camera") as Camera3D
	cam.set_meta("locked", true)
	cam.near = 0.02
	cam.fov = 40.0
	var feet: Vector3 = rig.global_position
	var fwd: Vector3 = rig.skel.global_transform.basis.z
	fwd.y = 0.0
	fwd = fwd.normalized()
	cam.global_position = feet + fwd * 2.6 + Vector3(0, 1.15, 0)
	cam.look_at(feet + Vector3(0, 1.05, 0), Vector3.UP)

	print("  mocap_action at start: %s" % String(rig.get("mocap_action")))
	# (1) whatever the game set up, untouched.
	for i in 30:
		rig.call("animate", DT, 0.0, false, "")
	await _shot(vp, "%s_1_game" % _who)
	# (2) with the clip stopped: procedural only.
	rig.call("stop_mocap")
	for i in 40:
		rig.call("animate", DT, 0.0, false, "")
	await _shot(vp, "%s_2_nomocap" % _who)
	# (3) the clip explicitly started again, so the A/B is not confounded by the
	#     order of operations.
	rig.call("play_action", "idle")
	rig.set("_mc_want_blend", 1.0)
	for i in 60:
		rig.call("animate", DT, 0.0, false, "")
	await _shot(vp, "%s_3_remocap" % _who)
	print("  mocap_action at end: %s  blend %.2f" % [
		String(rig.get("mocap_action")), float(rig.get("_mc_blend"))])
	quit()


func _shot(vp: SubViewport, name_: String) -> void:
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var img: Image = vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(name_ + ".png")))