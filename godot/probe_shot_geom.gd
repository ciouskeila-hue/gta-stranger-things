extends SceneTree
## Per-shot geometry with the LISTENER and SPEAKER identified correctly.
##
## probe_ots_geom.gd measured the SPEAKER on every shot and called it "subject",
## which is right for the wide and the over-the-shoulder and wrong for the
## REACTION shot — there the listener is the subject. That probe therefore
## reported a clean 1.67 m for reaction while the captured GIF showed the
## listener's face filling the frame. This one resolves subject/anchor from the
## shot kind, and also reports the screen height of BOTH heads, so a shot with
## the wrong person in it cannot read as healthy.

const SECONDS := 26.0


func _initialize() -> void:
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	for i in 8:
		await process_frame

	var story: Story = main.get("story") as Story
	var player: Player = main.get("player") as Player
	var dir: Director = main.get("director") as Director
	var cam: Camera3D = main.get("camera") as Camera3D

	var mission := {}
	var best_open := INF
	for m in story.available():
		var mm: Dictionary = m
		var sc: Array = mm.get("scene", [])
		if sc.size() < 4:
			continue
		var open := maxf(1.5, String((sc[0] as Dictionary).get("text", "")).length() / 5.2)
		if open < best_open:
			best_open = open
			mission = mm
	if mission.is_empty():
		print("no mission")
		quit()
		return
	var marker := story.marker_world(mission)
	player.global_position = marker + Vector3(0, 0.3, 14.6)
	player.rig.global_position = player.global_position
	for i in 3:
		await process_frame
	dir.run_scene(mission, player.rig)
	print("mission %s" % String(mission.get("id", "")))

	var t0 := Time.get_ticks_msec()
	var rows := {}
	var order: Array = []
	var last_key := ""
	var settle := {}
	while (Time.get_ticks_msec() - t0) / 1000.0 < SECONDS and dir.active:
		await process_frame
		if dir.other_rig == null:
			continue
		var line := int(dir._index)
		var kind := String(dir._shot_kind)
		var key := "%d|%s" % [line, kind]
		var hero: Node3D = player.rig
		var other: Node3D = dir.other_rig
		var hero_head: Vector3 = hero.call("head_position")
		var other_head: Vector3 = other.call("head_position")
		var hero_talking := bool(dir.talking.get("hero", false))

		# Reaction frames the LISTENER; every other kind frames the SPEAKER.
		var subj_h: Vector3
		var anch_h: Vector3
		var subj_rig: Node3D
		var anch_rig: Node3D
		if kind == "reaction":
			subj_h = other_head if hero_talking else hero_head
			subj_rig = other if hero_talking else hero
			anch_h = hero_head if hero_talking else other_head
			anch_rig = hero if hero_talking else other
		else:
			subj_h = hero_head if hero_talking else other_head
			subj_rig = hero if hero_talking else other
			anch_h = other_head if hero_talking else hero_head
			anch_rig = other if hero_talking else hero

		var d_subj := cam.global_position.distance_to(subj_h)
		var d_anch := cam.global_position.distance_to(anch_h)
		var subj_px := head_px(cam, subj_h, float(subj_rig.get("height")))
		var anch_px := head_px(cam, anch_h, float(anch_rig.get("height")))
		# How far off the lens axis the anchor sits, in degrees. A shoulder at the
		# frame edge is ~27 deg with this lens; the same figure for the subject
		# says whether the picture is centred on the speaker or on nobody.
		var fwd: Vector3 = -cam.global_transform.basis.z
		var off_subj := rad_to_deg(fwd.angle_to((subj_h - cam.global_position).normalized()))
		var off_anch := rad_to_deg(fwd.angle_to((anch_h - cam.global_position).normalized()))

		if key != last_key:
			last_key = key
			if not rows.has(key):
				rows[key] = {"line": line, "kind": kind, "who": "", "subj": subj_px,
					"anch": anch_px, "d_subj": d_subj, "d_anch": d_anch,
					"off_subj": off_subj, "off_anch": off_anch}
				order.append(key)
				settle[key] = 0
		else:
			settle[key] = int(settle.get(key, 0)) + 1
		# Hold the LAST stable frame's numbers: the lens settles over ~0.4 s and a
		# min/max over the whole shot reports the transition, not the framing.
		if int(settle.get(key, 0)) >= 30:
			var r: Dictionary = rows[key]
			r["subj"] = subj_px
			r["anch"] = anch_px
			r["d_subj"] = d_subj
			r["d_anch"] = d_anch
			r["off_subj"] = off_subj
			r["off_anch"] = off_anch
			r["who"] = String(dir._lines[line].get("who", "")) if line < dir._lines.size() else "?"

	for k in order:
		var r: Dictionary = rows[k]
		print("line %-2d %-8s who=%-5s  cam->subj=%4.2f  subj_head=%4.0f px  off=%4.1f deg  |  cam->anch=%4.2f  anch_head=%4.0f px  off=%4.1f deg" % [
			int(r["line"]), String(r["kind"]), String(r["who"]),
			float(r["d_subj"]), float(r["subj"]), float(r["off_subj"]),
			float(r["d_anch"]), float(r["anch"]), float(r["off_anch"])])
	quit()


func head_px(cam: Camera3D, head: Vector3, h: float) -> float:
	if cam.is_position_behind(head) or h < 0.1:
		return -1.0
	var a := cam.unproject_position(head)
	var b := cam.unproject_position(head - Vector3(0, h * 0.11, 0))
	return a.distance_to(b)