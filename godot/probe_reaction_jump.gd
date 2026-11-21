extends SceneTree
## probe_camera_cuts.gd found exactly one unexplained jump: 2.700 m at frame 157
## on a `reaction` shot with `cut?=false`. Every other large step landed on a cut.
## A 2.7 m slide WITHIN a shot is the one real defect that probe surfaced.
##
## Two candidate causes, and they need different fixes:
##   A. `_aim`'s `_cut` was consumed on the cut frame, so the NEXT frame eased from
##      where the camera was — but 2.7 m of easing in one frame is impossible at
##      the measured step sizes, so this only matters if `want` itself moved.
##   B. `want` (the reaction shot position) itself moved ~2.7 m between two frames,
##      because `_clear_of_walls` returned a very different answer once the camera
##      was on the other side of a building.
##
## Print the requested position every frame through the transition, alongside the
## camera's actual position, so the cause is visible rather than inferred.

const SECONDS := 22.0


func _initialize() -> void:
	var ps: PackedScene = load("res://scenes/main.tscn")
	var main := ps.instantiate()
	get_root().add_child(main)
	for i in 6:
		await process_frame

	var d: Director = main.director
	var cam: Camera3D = main.camera
	var mission: Dictionary = {}
	for m in main.story.missions:
		if m is Dictionary and not (m as Dictionary).get("scene", []).is_empty():
			mission = m
			break
	if mission.is_empty():
		quit()
		return
	d.run_scene(mission, main.player.rig)

	var prev_pos := Vector3.ZERO
	var prev_kind := ""
	var prev_line := -1
	var t0 := Time.get_ticks_msec()
	var frames := 0
	var interesting := 0
	while (Time.get_ticks_msec() - t0) / 1000.0 < SECONDS:
		await process_frame
		frames += 1
		if cam == null:
			continue
		var pos := cam.global_position
		var step := pos.distance_to(prev_pos) if prev_pos != Vector3.ZERO else 0.0
		# `_cut` is read AFTER the frame, so `_aim` has already consumed it and it
		# always reads false on the very frame it snapped. That made the earlier
		# run call a legitimate cut a "slide". Compare against the anchor directly:
		# when the lens IS the anchor it snapped this frame; when it is easing
		# toward it, the step is interpolated motion.
		var anchor: Vector3 = d._shot_anchor
		var on_anchor := pos.distance_to(anchor) < 0.02
		var gap := pos.distance_to(anchor)
		var kind := String(d._shot_kind)
		var kind_changed := kind != prev_kind
		var line_changed := int(d._index) != prev_line
		if step > 0.2 or kind_changed or line_changed:
			interesting += 1
			print("  f%-5d kind=%-9s step=%6.3f gap=%6.3f on_anchor=%-5s pos=(%7.2f,%5.2f,%7.2f)%s%s" % [
				frames, kind, step, gap, str(on_anchor), pos.x, pos.y, pos.z,
				"  KIND" if kind_changed else "",
				"  LINE" if line_changed else ""])
		prev_pos = pos
		prev_kind = kind
		prev_line = int(d._index)
	print("frames=%d  reported=%d" % [frames, interesting])
	quit()