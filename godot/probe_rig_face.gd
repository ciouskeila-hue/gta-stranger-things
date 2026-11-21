extends SceneTree
## Photograph each hero's face in FREE ROAM, from the follow camera, so a
## downturned face can be attributed: is it the rig's own rest pose, or a scene
## camera tilting down at it?
##
##   & $g --path <proj> -s probe_rig_face.gd

const OUT := "res://shots/faces"


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(800, 800)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	var main: Node3D = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	vp.add_child(main)
	for i in 45:
		await process_frame
	main.call("freeze_quality", 0.9, 2)
	if bool(main.get("night")):
		main.call("_toggle_night")
	var cam: Camera3D = main.get("camera") as Camera3D
	# LOCK THE CAMERA. `player.update_camera` runs every frame in free roam and
	# writes the follow-camera transform straight over anything a probe sets, so
	# the first take of this probe photographed the back of each hero's head from
	# the orbit camera and measured nothing at all. `main._process` still drives
	# the rig and the animation, which is exactly what is being photographed.
	cam.set_meta("locked", true)
	var hud = main.get("hud")
	if hud != null:
		hud.visible = false

	for id in ["mike", "hopper", "eleven"]:
		if String(main.player.rig.rig_id) != id:
			main.call("_swap_hero", id)
			for i in 30:
				await process_frame
			# RE-LOCK AFTER THE SWAP. `_swap_hero` clears the lock itself
			# (`main.gd:892`, `player.camera.set_meta("locked", false)`) so a normal
			# cast change hands the lens back to the follow camera. For this probe that
			# is exactly backwards: from the second hero onward `update_camera` resumed
			# overwriting the lens every frame, and eleven.png came out as the same
			# back-of-head shot three runs in a row.
			cam.set_meta("locked", true)
		var rig: Node3D = main.player.rig
		var hp: Vector3 = rig.call("head_position")
		# Park the lens a metre in front of the face at eye height and look
		# straight at it, so the picture is the POSE and nothing else. The rig's
		# own yaw is left alone, so a rig whose face is baked looking down shows
		# that here exactly as it does in a cutscene.
		# Take the facing from the SKELETON's global transform, not the Rig node's.
		# The rig node carries the character's yaw (main.gd sets `r.rotation.y = PI`)
		# while the imported model hangs under it with its own baked yaw, and
		# `head_position()` — the point this probe aims at — is
		# `skel.global_transform * pose`, i.e. skeleton space. Mixing the two frames
		# put the lens on the wrong side of the head twice: the first take used the
		# rig's basis while the camera was still being overwritten every frame, and the
		# second used the rig's basis with the lock on and photographed the back of
		# the skull. Both were the same frame error.
		var fwd: Vector3 = rig.skel.global_transform.basis.z.normalized()
		fwd.y = 0.0
		fwd = fwd.normalized()
		cam.global_position = hp + fwd * 0.62 + Vector3(0, 0.02, 0)
		cam.look_at(hp, Vector3.UP)
		# NO `await` between placing the lens and reading the frame. `main._process`
		# runs on every frame and `player.update_camera` is gated by the lock, but the
		# rig's own animation step is not — and a yield here let a frame render from
		# the new transform before `look_at` was applied, which is why two earlier
		# takes came out identical to the previous run. Rendering is requested
		# explicitly instead.
		await RenderingServer.frame_post_draw
		print("  hp=%s cam=%s  |cam-hp|=%.2f  fwd=%s  rot.y=%.2f  skelRot=%.2f" % [
			str(hp), str(cam.global_position),
			cam.global_position.distance_to(hp), str(fwd),
			rig.rotation.y, rig.skel.global_rotation.y])
		await RenderingServer.frame_post_draw
		var img: Image = vp.get_texture().get_image()
		if img:
			img.save_png(ProjectSettings.globalize_path(OUT.path_join(id + "_front.png")))
			print("%s face shot saved" % id)
		else:
			print("%s FAILED" % id)
	quit()