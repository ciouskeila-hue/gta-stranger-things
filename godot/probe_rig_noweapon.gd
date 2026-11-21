extends SceneTree
## Does the deformation survive with the weapon taken away?
##
## Every rig render so far was shot with `hold_on == true`, because the player
## spawns holding the shotgun and `_swap_hero` re-equips. That routes every arm
## through `_place_arm_rolled`, whose targets come from the GUN's grip points —
## which are authored in world space for an adult. Mike is 1.45 m with a 0.33 m
## arm. This probe renders the same four rigs with the weapon explicitly dropped,
## so "the arms are wrong" and "the arms are wrong BECAUSE they are reaching for a
## gun they cannot reach" stop being the same picture.
##
##   & $g --path <proj> -s probe_rig_noweapon.gd

const OUT := "res://shots/noweapon"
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
	var hud = main.get("hud")
	if hud != null:
		hud.visible = false
	var cam: Camera3D = main.get("camera") as Camera3D
	cam.set_meta("locked", true)
	cam.fov = 34.0
	cam.near = 0.02

	for id in IDS:
		if String(main.player.rig.rig_id) != id:
			main.call("_swap_hero", id)
			for i in 30:
				await process_frame
		var rig: Node3D = main.player.rig
		_drop_weapon(main, rig)
		cam.set_meta("locked", true)
		for i in 45:
			await process_frame
		cam.set_meta("locked", true)
		print("=== %s  hold_on=%s  hold_blend=%.3f  arm_blend=%.3f  height=%.3f" % [
			id, str(rig.get("hold_on")), float(rig.get("_hold_blend")),
			float(rig.get("_arm_blend")), float(rig.get("height"))])
		var feet := rig.global_position
		var fwd: Vector3 = rig.skel.global_transform.basis.z
		fwd.y = 0.0
		fwd = fwd.normalized()
		for bearing in [["front", 0.0], ["q34", 0.75], ["side", 1.5708]]:
			var a := float(bearing[1])
			var d := fwd.rotated(Vector3.UP, a)
			var at := feet + d * 3.0 + Vector3(0, 1.0, 0)
			var look := feet + Vector3(0, 0.9, 0)
			cam.global_position = at
			cam.look_at(look, Vector3.UP)
			await RenderingServer.frame_post_draw
			cam.global_position = at
			cam.look_at(look, Vector3.UP)
			await RenderingServer.frame_post_draw
			var img: Image = vp.get_texture().get_image()
			if img:
				img.save_png(ProjectSettings.globalize_path(
					OUT.path_join("%s_%s.png" % [id, String(bearing[0])])))
			cam.set_meta("locked", true)
		# Anim strip with no weapon either: the gesture path on its own.
		rig.call("play_gesture", "explain")
		for k in 4:
			for i in 8:
				await process_frame
			_drop_weapon(main, rig)
			cam.set_meta("locked", true)
			cam.global_position = feet + fwd * 3.0 + Vector3(0, 1.0, 0)
			cam.look_at(feet + Vector3(0, 0.9, 0), Vector3.UP)
			await RenderingServer.frame_post_draw
			var im: Image = vp.get_texture().get_image()
			if im:
				im.save_png(ProjectSettings.globalize_path(
					OUT.path_join("%s_g%d.png" % [id, k])))
	quit()


## Take the gun out of this character's hands, by every route the code offers.
func _drop_weapon(main: Node3D, rig: Node3D) -> void:
	rig.set("hold_on", false)
	rig.set("hold_r", Vector3.ZERO)
	rig.set("hold_l", Vector3.ZERO)
	rig.set("hold_roll", Vector3.ZERO)
	var w = main.get("weapon")
	if w != null:
		w.call("set_shown", false)