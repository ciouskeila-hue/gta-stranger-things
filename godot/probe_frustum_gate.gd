extends SceneTree
## Does the "only light a body that is in the picture" gate actually fire?
##
## `_place_other_fill` fades the second lamp out when its target is behind the
## lens or outside the frustum. Under `--headless` there is no real viewport and
## `is_position_in_frustum` answers false for everything, so a headless run can
## never show whether the gate works in the frame that ships. This runs it in a
## real window and prints, per shot kind, the gate's verdict next to the same
## test done independently, plus what the lamp did as a result.
##
##   & $g --path <proj> -s probe_frustum_gate.gd

const SAVE_REL := "user://season1.json"
const BACKUP_REL := "user://frustum_gate_backup.json"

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
	for i in 60:
		await process_frame
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
	Engine.max_fps = 0
	for i in 20:
		await process_frame

	var story: Story = _main.get("story") as Story
	var player: Player = _main.get("player") as Player
	_dir = _main.get("director") as Director
	_cam = _main.get("camera") as Camera3D
	var hud := _main.get("hud") as CanvasLayer
	if hud:
		hud.visible = false
	_main.call("freeze_quality", 1.0, 0)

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
		# Let the fade settle before reading it.
		for i in 40:
			await process_frame
		var f2: SpotLight3D = _dir.get("_fill2")
		var hero: Node3D = player.rig
		var other: Node3D = _dir.other_rig
		var hf: Vector3 = _dir.call("_face_point", hero)
		var of: Vector3 = _dir.call("_face_point", other)
		var hero_in := _in_frame(hf)
		var other_in := _in_frame(of)
		print("%-8s hero_in=%-5s other_in=%-5s | L2 e=%.3f vis=%-5s w=%.3f d_hero=%.2f d_other=%.2f" % [
			kind, str(hero_in), str(other_in),
			f2.light_energy, str(f2.visible), float(_dir.get("_fill2_w")),
			f2.global_position.distance_to(hf), f2.global_position.distance_to(of)])
		seen[kind] = true
	Input.action_release("advance")
	print("kinds=%s" % str(seen.keys()))
	_restore()


func _restore() -> void:
	if FileAccess.file_exists(BACKUP_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(BACKUP_REL),
			ProjectSettings.globalize_path(SAVE_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(BACKUP_REL))