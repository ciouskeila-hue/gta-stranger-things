extends SceneTree
## Close-up of the hero in the real game scene, at the distance the cutscenes use.
##
## The 420x640 full-body montage is too small to judge: at that size a sleeve, a
## torn seam and a lighting artifact all read as "dark". This frames the head and
## torso the way a two-shot does and shoots four angles, so a defect can be named
## instead of guessed at.
##
##   & $g --path <proj> -s probe_closeup.gd [rig_id] [frames]

const OUT := "res://shots/closeup"

var _who := "mike_fixed"
var _frames := 30


func _initialize() -> void:
	var a := OS.get_cmdline_user_args()
	if a.size() > 0:
		_who = String(a[0])
	if a.size() > 1:
		_frames = int(String(a[1]))
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(560, 720)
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
		for i in 14:
			await process_frame
	if combat != null:
		combat.set("weapon", null)
	var rig: Node3D = main.player.rig
	for i in _frames:
		rig.call("animate", 1.0 / 60.0, 0.0, false, "")
	var cam: Camera3D = main.get("camera") as Camera3D
	cam.set_meta("locked", true)
	cam.near = 0.01
	cam.fov = 42.0
	var feet: Vector3 = rig.global_position
	var fwd: Vector3 = rig.skel.global_transform.basis.z
	fwd.y = 0.0
	fwd = fwd.normalized()
	var right := Vector3.UP.cross(fwd).normalized()
	# head/chest framing
	for spot in [["front", fwd], ["left", right], ["back", -fwd], ["right", -right]]:
		var dirv: Vector3 = spot[1]
		cam.global_position = feet + dirv * 1.35 + Vector3(0, 1.28, 0)
		cam.look_at(feet + Vector3(0, 1.22, 0), Vector3.UP)
		await _shot(vp, "%s_head_%s" % [_who, String(spot[0])])
	# torso and hips
	cam.global_position = feet + fwd * 1.55 + Vector3(0, 1.02, 0)
	cam.look_at(feet + Vector3(0, 0.98, 0), Vector3.UP)
	await _shot(vp, "%s_torso" % _who)
	cam.global_position = feet + fwd * 1.55 + Vector3(0, 0.62, 0)
	cam.look_at(feet + Vector3(0, 0.58, 0), Vector3.UP)
	await _shot(vp, "%s_hips" % _who)
	print("  done %s" % _who)
	quit()


func _shot(vp: SubViewport, name_: String) -> void:
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var img: Image = vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(name_ + ".png")))