extends SceneTree
## Does the face lamp light the person the shot is actually about?
##
## The lamp is aimed per shot kind, and each branch derives its target separately
## from the branch that places the camera. When those two derivations disagree
## the lamp lights somebody who is not in the picture while the subject stays
## dark — which looks exactly like "the fill does nothing" and is invisible in a
## still, because the frame is only wrong in what it does NOT light.
##
## This walks a real scene and, every frame, records:
##   * the shot kind and which body the camera is framed on (the SUBJECT);
##   * which rig the lamp is nearest to (the LAMP TARGET);
##   * whether each of them is inside the lens frustum.
## A frame where the lamp target is not the subject, or where either is out of
## frame while the lamp is on them, is a failure and is printed.
##
## Headless: this is all transforms and frustum tests, nothing is drawn.
##
##   & $g --path <proj> --headless -s probe_fill_target.gd

const SAVE_REL := "user://season1.json"
const BACKUP_REL := "user://filltarget_backup.json"
const TOL := 0.25   # metres: closer to this rig's face than the other = aimed at it

var _main: Node3D
var _dir: Director
var _cam: Camera3D


func _initialize() -> void:
	await _run()
	quit()


func _in_frame(p: Vector3) -> bool:
	return (not _cam.is_position_behind(p)) and _cam.is_position_in_frustum(p)


func _run() -> void:
	if FileAccess.file_exists(SAVE_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(SAVE_REL),
			ProjectSettings.globalize_path(BACKUP_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(SAVE_REL))

	_main = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(_main)
	for i in 40:
		await process_frame
	var story: Story = _main.get("story") as Story
	var player: Player = _main.get("player") as Player
	_dir = _main.get("director") as Director
	_cam = _main.get("camera") as Camera3D

	if story.available().is_empty():
		story.done.clear()
	var mission := {}
	for m in story.missions:
		var sc: Array = (m as Dictionary).get("scene", [])
		if sc.size() < 8:
			continue
		var who := {}
		for l in sc:
			var w := String((l as Dictionary).get("who", ""))
			if w != "":
				who[w] = true
		if who.size() >= 2:
			mission = m
			break
	if mission.is_empty():
		print("no two-voice mission")
		_restore()
		return
	var marker: Vector3 = story.marker_world(mission)
	print("mission=%s lines=%d" % [String(mission.get("id", "")),
		(mission.get("scene", []) as Array).size()])
	player.global_position = marker + Vector3(0.3, 0.3, 14.6)
	player.rig.global_position = player.global_position
	for i in 3:
		await process_frame
	_dir.run_scene(mission, player.rig)
	for i in 25:
		await process_frame
	if _dir.other_rig == null:
		print("no listener")
		_restore()
		return

	var stats := {}
	var bad := 0
	var printed := 0
	var guard := 0
	while _dir.active and guard < 1400:
		guard += 1
		Input.action_press("advance")
		await process_frame
		Input.action_release("advance")
		await process_frame
		var fill: SpotLight3D = _dir.get("_fill")
		if fill == null or not is_instance_valid(fill) or fill.light_energy < 0.05:
			continue
		if not bool(_dir.talking.get("hero", false)) and not bool(_dir.talking.get("other", false)):
			continue
		var hero: Node3D = player.rig
		var other: Node3D = _dir.other_rig
		if other == null:
			continue
		var kind := String(_dir._shot_kind)
		var hero_f: Vector3 = _dir.call("_face_point", hero)
		var other_f: Vector3 = _dir.call("_face_point", other)
		var lp: Vector3 = fill.global_position
		var target: Node3D = hero if lp.distance_to(hero_f) < lp.distance_to(other_f) else other
		var away: Node3D = other if target == hero else hero
		var t_f: Vector3 = hero_f if target == hero else other_f
		var a_f: Vector3 = other_f if target == hero else hero_f
		var gap: float = absf(lp.distance_to(hero_f) - lp.distance_to(other_f))
		# The subject is whoever the lens is closest to, of the two faces.
		var subject: Node3D = hero if _cam.global_position.distance_to(hero_f) \
			< _cam.global_position.distance_to(other_f) else other
		var key := "%s|%s" % [kind, String(target.get("rig_id"))]
		if not stats.has(key):
			stats[key] = {"n": 0, "target_out": 0, "wrong_subj": 0, "gap_min": 99.0}
		var s: Dictionary = stats[key]
		s["n"] = int(s["n"]) + 1
		var t_in := _in_frame(t_f)
		var a_in := _in_frame(a_f)
		if not t_in:
			s["target_out"] = int(s["target_out"]) + 1
		# The lamp should be on the SUBJECT of the shot when the subject is in
		# frame; when the subject is off frame the shot is meaningless anyway.
		var subj_in := _in_frame(hero_f if subject == hero else other_f)
		if subj_in and target != subject:
			s["wrong_subj"] = int(s["wrong_subj"]) + 1
		if gap < float(s["gap_min"]):
			s["gap_min"] = gap
		if subj_in and target != subject and printed < 12:
			printed += 1
			print("  BAD kind=%-8s target=%-6s(in=%s) subject=%-6s(in=%s) gap=%.2f" % [
				kind, String(target.get("rig_id")), str(t_in),
				String(subject.get("rig_id")), str(subj_in), gap])
		if subj_in and target != subject:
			bad += 1
	Input.action_release("advance")
	print("--- lamp target vs shot subject ---")
	for k in stats.keys():
		var s: Dictionary = stats[k]
		print("%-22s n=%4d target_off_frame=%4d wrong_subject=%4d  min_gap=%.2fm" % [
			String(k), int(s["n"]), int(s["target_out"]),
			int(s["wrong_subj"]), float(s["gap_min"])])
	print("TOTAL wrong-subject frames=%d" % bad)
	_restore()


func _restore() -> void:
	if FileAccess.file_exists(BACKUP_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(BACKUP_REL),
			ProjectSettings.globalize_path(SAVE_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(BACKUP_REL))