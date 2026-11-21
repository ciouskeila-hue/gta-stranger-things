extends SceneTree
## Frame the HEAD of each character, at the height that character actually has.
##
## The previous face probe used a fixed camera height (1.30 m), which on a 1.86 m
## body is the chest and on a 1.45 m body is the face. So the "four faces" sheet
## showed three chests. This measures each rig's real head height from its own
## skeleton and frames there, so a face can be compared to a face.
##
##   & $g --path <proj> -s probe_faces.gd [ids]

const OUT := "res://shots/faces"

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
	vp.size = Vector2i(520, 640)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	var main: Node3D = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	vp.add_child(main)
	for i in 40:
		await process_frame
	main.call("freeze_quality", 0.85, 2)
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
		for i in 24:
			rig.call("animate", 1.0 / 60.0, 0.0, false, "")
		var sk: Skeleton3D = rig.get("skel") as Skeleton3D
		var head_y := 1.30
		var hb := sk.find_bone("head")
		if hb >= 0:
			head_y = (sk.get_bone_global_pose(hb)).origin.y
		var feet: Vector3 = rig.global_position
		var fwd: Vector3 = rig.skel.global_transform.basis.z
		fwd.y = 0.0
		fwd = fwd.normalized()
		var cam: Camera3D = main.get("camera") as Camera3D
		cam.set_meta("locked", true)
		cam.near = 0.01
		cam.fov = 34.0
		var cam_y := head_y + feet.y + 0.02
		cam.global_position = Vector3(feet.x, cam_y, feet.z) + fwd * 0.80
		cam.look_at(Vector3(feet.x, cam_y - 0.03, feet.z), Vector3.UP)
		rig.call("place_fill_light", cam.global_position)
		for i in 3:
			await process_frame
		await _shot(vp, "%s_face" % id)
		# mouth open frame, so the jaw can be judged
		rig.call("play_action", "talk")
		for i in 30:
			rig.call("animate", 1.0 / 60.0, 0.0, false, "talk")
		await _shot(vp, "%s_talk" % id)
		print("  %s head_y %.3f" % [id, head_y])
	quit()


func _shot(vp: SubViewport, name_: String) -> void:
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var img: Image = vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(name_ + ".png")))