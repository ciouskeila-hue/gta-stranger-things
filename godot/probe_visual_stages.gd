extends SceneTree
## Where do the black shards come from: the ASSET at rest, the idle animation, or
## the gesture? Renders the same camera four times with progressively more of the
## system switched on, so a defect that is already in the GLB cannot be mistaken
## for a defect the code introduced.
##
##   & $g --path <proj> -s probe_visual_stages.gd mike

const DT := 1.0 / 60.0
const OUT := "res://shots/stages"

var _main: Node3D
var _who := "mike"


func _initialize() -> void:
	if OS.get_cmdline_user_args().size() > 0:
		_who = String(OS.get_cmdline_user_args()[0])
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(480, 720)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	_main = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	vp.add_child(_main)
	for i in 40:
		await process_frame
	_main.call("freeze_quality", 0.9, 2)
	_main.set_process(false)
	var combat = _main.get("combat")
	if combat != null:
		combat.set("weapon", null)
	var hud = _main.get("hud")
	if hud != null:
		hud.visible = false
	if String(_main.player.rig.rig_id) != _who:
		_main.call("_swap_hero", _who)
		for i in 10:
			await process_frame
	if combat != null:
		combat.set("weapon", null)
	var rig: Node3D = _main.player.rig
	var sk: Skeleton3D = rig.skel
	var cam: Camera3D = _main.get("camera") as Camera3D
	cam.set_meta("locked", true)
	cam.near = 0.02
	var feet: Vector3 = rig.global_position
	var fwd: Vector3 = sk.global_transform.basis.z
	fwd.y = 0.0
	fwd = fwd.normalized()
	cam.fov = 40.0
	cam.global_position = feet + fwd * 2.2 + Vector3(0, 1.05, 0)
	cam.look_at(feet + Vector3(0, 0.95, 0), Vector3.UP)

	# (1) raw GLB: every bone forced back to its rest transform, no animation.
	rig.call("stop_mocap")
	sk.reset_bone_poses()
	rig.set("_hold_blend", 0.0)
	await _shot(vp, "%s_1_rest" % _who)

	# (2) idle: the rig's own breathing, no gesture.
	rig.set("_talk_prev", {})
	for i in 120:
		rig.call("animate", DT, 0.0, false, "")
	await _shot(vp, "%s_2_idle" % _who)

	# (3) gesture, mid-way through the blend.
	rig.call("play_gesture", "explain")
	rig.set("_talk_prev", {})
	for i in 45:
		rig.call("animate", DT, 0.0, true, "explain")
	await _shot(vp, "%s_3_gesture45" % _who)

	# (4) gesture, fully blended.
	for i in 75:
		rig.call("animate", DT, 0.0, true, "explain")
	await _shot(vp, "%s_4_gesture120" % _who)
	quit()


func _shot(vp: SubViewport, name_: String) -> void:
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var img: Image = vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(name_ + ".png")))