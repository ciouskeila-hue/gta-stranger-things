extends SceneTree
## Photograph every rig from four bearings, plus a short animation strip, so a
## deformation bug can be SEEN rather than argued about.
##
##   & $g --path <proj> -s probe_rig_check.gd
##
## One rig at a time, parked on flat ground with the town switched off the
## picture: the point is the model, not the scenery. The lens is locked because
## `player.update_camera` writes the follow-camera transform every frame.

const OUT := "res://shots/rigcheck"
const IDS := ["mike", "hopper", "eleven", "carla"]


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(420, 720)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	var main: Node3D = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	vp.add_child(main)
	for i in 40:
		await process_frame
	main.call("freeze_quality", 0.9, 2)
	if bool(main.get("night")):
		main.call("_toggle_night")
	var cam: Camera3D = main.get("camera") as Camera3D
	var hud = main.get("hud")
	if hud != null:
		hud.visible = false
	cam.set_meta("locked", true)
	cam.fov = 34.0
	cam.near = 0.02

	for id in IDS:
		if String(main.player.rig.rig_id) != id:
			main.call("_swap_hero", id)
			for i in 30:
				await process_frame
			cam.set_meta("locked", true)
		var rig: Node3D = main.player.rig
		var feet := rig.global_position
		var hp: Vector3 = rig.call("head_position")
		print("=== %s  height=%.3f  head=%.3f  scale=%s" % [
			id, float(rig.get("height")), hp.y, str(rig.scale)])
		for bearing in [["front", 0.0], ["q34", 0.7], ["side", 1.5708], ["back", 3.1416]]:
			var nm := String(bearing[0])
			var a := float(bearing[1])
			# The rig's face is its skeleton's local +Z (the same frame `_face_point`
			# and the mouth inset use).
			var fwd: Vector3 = rig.skel.global_transform.basis.z.normalized()
			fwd.y = 0.0
			fwd = fwd.normalized()
			var d := Vector3(fwd.x, 0, fwd.z).rotated(Vector3.UP, a)
			cam.global_position = feet + d * 3.1 + Vector3(0, 1.05, 0)
			cam.look_at(feet + Vector3(0, 0.95, 0), Vector3.UP)
			await RenderingServer.frame_post_draw
			cam.global_position = feet + d * 3.1 + Vector3(0, 1.05, 0)
			cam.look_at(feet + Vector3(0, 0.95, 0), Vector3.UP)
			await RenderingServer.frame_post_draw
			var img: Image = vp.get_texture().get_image()
			if img:
				img.save_png(ProjectSettings.globalize_path(
					OUT.path_join("%s_%s.png" % [id, nm])))

		# Animation strip: force a gesture clip and sample it, so a limb that tears
		# or a jaw that decouples shows up as a frame.
		rig.call("play_gesture", Director.voice_of("麦克"))
		for k in 6:
			for i in 6:
				await process_frame
			await RenderingServer.frame_post_draw
			var im: Image = vp.get_texture().get_image()
			if im:
				im.save_png(ProjectSettings.globalize_path(
					OUT.path_join("%s_anim%d.png" % [id, k])))
		print("  wrote 4 bearings + 6 anim frames")
	quit()