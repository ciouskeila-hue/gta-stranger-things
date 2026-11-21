extends SceneTree
## Render the SAME pose twice — once with the skin repair pass and once without it
## — so the two can be laid side by side and looked at. Every earlier version of
## the repair was judged by an edge-stretch number, and a number cannot show a
## jacket exploding into shards. This probe exists because the number and the
## picture disagreed.
##
##   $env:RIG_SKIN_REPAIR = "0" ; & $g --path <proj> -s probe_visual_ab.gd n
##   $env:RIG_SKIN_REPAIR = "1" ; & $g --path <proj> -s probe_visual_ab.gd y

const DT := 1.0 / 60.0
const OUT := "res://shots/ab"

var _main: Node3D
var _tag := "x"


func _initialize() -> void:
	if OS.get_cmdline_user_args().size() > 0:
		_tag = String(OS.get_cmdline_user_args()[0])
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
	var cam: Camera3D = _main.get("camera") as Camera3D
	cam.set_meta("locked", true)
	cam.near = 0.02
	for id in ["mike", "hopper"]:
		if String(_main.player.rig.rig_id) != id:
			_main.call("_swap_hero", id)
			for i in 10:
				await process_frame
		if combat != null:
			combat.set("weapon", null)
		var rig: Node3D = _main.player.rig
		rig.call("stop_mocap")
		rig.call("play_gesture", "explain")
		rig.set("_talk_prev", {})
		for i in 60:
			rig.call("animate", DT, 0.0, true, "explain")
			await process_frame
		var feet: Vector3 = rig.global_position
		var fwd: Vector3 = rig.skel.global_transform.basis.z
		fwd.y = 0.0
		fwd = fwd.normalized()
		# Front, three-quarter, side, and a face close-up, all from the same frame.
		await _shoot(vp, cam, "%s_%s_front" % [id, _tag], feet + fwd * 2.2 + Vector3(0, 1.05, 0),
			feet + Vector3(0, 0.95, 0), 40.0)
		await _shoot(vp, cam, "%s_%s_side" % [id, _tag], feet + fwd.rotated(Vector3.UP, 1.5708) * 2.2 + Vector3(0, 1.05, 0),
			feet + Vector3(0, 0.95, 0), 40.0)
		await _shoot(vp, cam, "%s_%s_face" % [id, _tag], feet + fwd * 0.55 + Vector3(0, 1.52, 0),
			feet + Vector3(0, 1.50, 0), 30.0)
		print("%s done" % id)
	quit()


func _shoot(vp: SubViewport, cam: Camera3D, name_: String, eye: Vector3,
		at: Vector3, fov: float) -> void:
	cam.fov = fov
	cam.global_position = eye
	cam.look_at(at, Vector3.UP)
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var img: Image = vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(name_ + ".png")))