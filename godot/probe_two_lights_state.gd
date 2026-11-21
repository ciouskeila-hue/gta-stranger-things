extends SceneTree
## Per shot kind: which lamp is on, at what energy, and aimed at whom.
##
## The second lamp exists so that the body which is NOT the subject still has
## light on it. Whether it actually comes on is a state question, not a pixel
## question, and it is the first thing to check before blaming the framing.
##
## Headless: transforms and lamp state only.
##
##   & $g --path <proj> --headless -s probe_two_lights_state.gd

const SAVE_REL := "user://season1.json"
const BACKUP_REL := "user://twolights_backup.json"

var _main: Node3D
var _dir: Director


func _initialize() -> void:
	await _run()
	quit()


func _near(lamp: SpotLight3D, subj: Node3D) -> float:
	if lamp == null or subj == null:
		return 999.0
	return lamp.global_position.distance_to(_dir.call("_face_point", subj))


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
	var marker: Vector3 = story.marker_world(mission)
	print("mission=%s" % String(mission.get("id", "")))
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

	var seen := {}
	var guard := 0
	while _dir.active and guard < 1200 and seen.size() < 4:
		guard += 1
		Input.action_press("advance")
		await process_frame
		Input.action_release("advance")
		await process_frame
		var kind := String(_dir._shot_kind)
		if seen.has(kind):
			continue
		var f1: SpotLight3D = _dir.get("_fill")
		var f2: SpotLight3D = _dir.get("_fill2")
		if f1 == null or f2 == null:
			print("lamps missing")
			break
		var hero: Node3D = player.rig
		var other: Node3D = _dir.other_rig
		var hero_speaks := bool(_dir.talking.get("hero", false))
		var other_speaks := bool(_dir.talking.get("other", false))
		print("%-8s hero_speaks=%-5s other_speaks=%-5s | L1 e=%.2f vis=%-5s d_hero=%.2f d_other=%.2f | L2 e=%.2f vis=%-5s d_hero=%.2f d_other=%.2f" % [
			kind, str(hero_speaks), str(other_speaks),
			f1.light_energy, str(f1.visible), _near(f1, hero), _near(f1, other),
			f2.light_energy, str(f2.visible), _near(f2, hero), _near(f2, other)])
		seen[kind] = true
	Input.action_release("advance")
	print("kinds=%s" % str(seen.keys()))
	_restore()


func _restore() -> void:
	if FileAccess.file_exists(BACKUP_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(BACKUP_REL),
			ProjectSettings.globalize_path(SAVE_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(BACKUP_REL))