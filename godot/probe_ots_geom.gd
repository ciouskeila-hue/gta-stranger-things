extends SceneTree
## Measures the over-the-shoulder geometry the director actually produces:
## how far apart the two speakers stand, how far the lens sits from the anchor
## and from the subject, and how many pixels tall the subject's head comes out.
##
## Written because the captured GIF showed an ots shot where the anchor's torso
## filled half the frame and the speaker was a distant figure — the speaker's
## mouth unreadable while he was the one talking. Geometry only, so headless is
## fine (nothing is drawn).

## Long enough for the whole m02 conversation; the camera eases into each new
## shot over ~0.4 s, so sampling on the line-change frame measures the OLD lens
## position, not the new one.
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
		var sc: Array = (m as Dictionary).get("scene", [])
		if sc.size() < 4:
			continue
		var open := maxf(1.5, String((sc[0] as Dictionary).get("text", "")).length() / 5.2)
		if open < best_open:
			best_open = open
			mission = m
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
	print("mission %s  marker=(%.1f,%.1f)" % [
		String(mission.get("id", "")), marker.x, marker.z])

	var t0 := Time.get_ticks_msec()
	# Accumulate per (shot, line) across EVERY frame, not just the frame the line
	# changes on. The lens eases into a new shot over ~0.4 s; sampled on the cut
	# frame it is still the previous shot's position, which is what made line 4
	# read cam->anchor=0.66 m even though the new anchor guard was in place.
	var rows := {}
	var order: Array = []
	while (Time.get_ticks_msec() - t0) / 1000.0 < SECONDS and dir.active:
		await process_frame
		if dir.other_rig == null:
			continue
		var kind := String(dir._shot_kind)
		var line := int(dir._index)
		var key := "%d|%s" % [line, kind]
		if not rows.has(key):
			rows[key] = {"line": line, "kind": kind, "sep": 0.0, "subj": 1e9,
				"anch": 1e9, "head": 0.0, "anchor": "", "n": 0}
			order.append(key)
		var row: Dictionary = rows[key]

		var hero_h: Vector3 = player.rig.call("head_position")
		var other_h: Vector3 = dir.other_rig.call("head_position")
		var sep: float = Vector2(hero_h.x - other_h.x, hero_h.z - other_h.z).length()
		var hero_talking := bool(dir.talking.get("hero", false))
		var subject := other_h if hero_talking else hero_h
		var anchor := hero_h if hero_talking else other_h
		var d_subj := cam.global_position.distance_to(subject)
		var d_anch := cam.global_position.distance_to(anchor)
		# Screen height of the subject's head, in viewport pixels.
		var h := float(player.rig.get("height"))
		var a := cam.unproject_position(subject)
		var b := cam.unproject_position(subject - Vector3(0, h * 0.11, 0))
		var head_px := 0.0
		if not cam.is_position_behind(subject):
			head_px = a.distance_to(b)

		row["sep"] = sep
		row["subj"] = minf(float(row["subj"]), d_subj)
		row["anch"] = minf(float(row["anch"]), d_anch)
		row["head"] = maxf(float(row["head"]), head_px)
		row["anchor"] = "hero" if hero_talking else "other"
		row["n"] = int(row["n"]) + 1

	for k in order:
		var r: Dictionary = rows[k]
		print("line %-2d %-8s  who=%-5s  sep=%4.2f m  cam->subj min=%4.2f  cam->anchor min=%4.2f  head max=%3.0f px  anchor=%s  frames=%d" % [
			int(r["line"]), String(r["kind"]),
			String(dir._lines[int(r["line"])].get("who", "")) if int(r["line"]) < dir._lines.size() else "?",
			float(r["sep"]), float(r["subj"]), float(r["anch"]), float(r["head"]),
			String(r["anchor"]), int(r["n"])])
	quit()