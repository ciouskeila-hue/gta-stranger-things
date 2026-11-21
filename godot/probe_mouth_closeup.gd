extends SceneTree
## Frame the MOUTH, and nothing else, so it can be judged at pixel scale.
##
## Every earlier face sheet framed a whole head in a 520x640 panel, which puts the
## lips at about 12x4 pixels — far too small to tell "closed lips with a lip line"
## from "an open hole showing teeth". Crops of those panels were guesses at
## coordinates and landed on the chin shadow instead of the mouth.
##
## This one measures where the mouth IS from the skeleton (the jaw bone, falling
## back to head + a downward offset), puts the lens 0.32 m in front of it at
## fov 16, and renders 900x700. Four frames per character:
##
##   rest    jaw at rest, no clip                 — is the mouth closed?
##   clip    an idle clip playing, still silent   — does the clip move the jaw?
##   open    jaw forced to 1.0                     — does the jaw open at all?
##   talk    the talk action playing              — does speech move the lips?
##
##   & $g --path <proj> -s probe_mouth_closeup.gd [ids]

const OUT := "res://shots/mouth"

var _ids := ["mike_fixed", "hopper", "carla", "eleven"]


func _initialize() -> void:
	var a := OS.get_cmdline_user_args()
	if a.size() > 0:
		_ids = []
		for x in a:
			_ids.append(String(x))
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(900, 700)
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
	for id in _ids:
		if String(main.player.rig.rig_id) != id:
			main.call("_swap_hero", id)
			for i in 16:
				await process_frame
		if combat != null:
			combat.set("weapon", null)
		var rig: Node3D = main.player.rig
		rig.call("stop_mocap")
		for i in 20:
			rig.call("animate", 1.0 / 60.0, 0.0, false, "")
		var cam: Camera3D = main.get("camera") as Camera3D
		cam.set_meta("locked", true)
		cam.near = 0.005
		cam.far = 20.0
		cam.fov = 20.0
		var mouth: Vector3 = _mouth_point(rig)
		var fwd: Vector3 = rig.skel.global_transform.basis.z
		fwd.y = 0.0
		fwd = fwd.normalized()
		cam.global_position = mouth + fwd * 0.40
		cam.look_at(mouth, Vector3.UP)
		# The chest lamp is the only thing lighting the face from the front; without
		# it the mouth is a black hole and the texture cannot be judged.
		rig.call("place_fill_light", cam.global_position)
		for i in 4:
			await process_frame
		print("%-11s mouth %s  cam %s" % [id, str(mouth), str(cam.global_position)])

		rig.call("stop_mocap")
		rig.call("hold_jaw", 0.0)
		for i in 20:
			rig.call("animate", 1.0 / 60.0, 0.0, false, "")
		rig.call("hold_jaw", 0.0)
		await _shot(vp, "%s_rest" % id)

		rig.call("hold_jaw", 1.0)
		for i in 2:
			await process_frame
		await _shot(vp, "%s_open" % id)

		rig.call("hold_jaw", 0.0)
		rig.call("play_action", "talk")
		for i in 40:
			rig.call("animate", 1.0 / 60.0, 0.0, true, "talk")
		await _shot(vp, "%s_talk" % id)
	quit()


## Where the lips are, from the rig's own skeleton.
##
## The FIRST version used the JAW bone's own basis for "forward", and the frame
## landed on the ear and shoulder: a jaw bone's local Z is not the look direction,
## it is whatever the exporter wrote. The rig's FORWARD comes from the skeleton
## node, which is the axis the walk code and `probe_faces.gd` both already use;
## only the POSITION is taken from a bone.
## The lips sit at a fixed fraction of BODY HEIGHT below the crown, measured from
## mike's own asset: his lip seam is at y 1.258 on a 1.45 m body, i.e. 0.87 h. The
## bone anchors are useless here — the crowd rigs' `head` bone is at the base of
## the skull (hopper's is 1.58 on a 1.86 m body, 0.85 h, which is the neck), and
## the jaw bone's basis is not the look direction. Height is a property of the
## body, so the body is what it is derived from.
func _mouth_point(rig: Node3D) -> Vector3:
	var sk: Skeleton3D = rig.get("skel") as Skeleton3D
	var h := float(rig.get("height"))
	var fwd: Vector3 = sk.global_transform.basis.z
	fwd.y = 0.0
	fwd = fwd.normalized()
	var root: Vector3 = rig.global_position
	return Vector3(root.x, root.y + h * 0.88, root.z) + fwd * (h * 0.05)


func _shot(vp: SubViewport, name_: String) -> void:
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var img: Image = vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(name_ + ".png")))