extends SceneTree
## Does the supporting-body lamp EVER reach a useful output?
##
## `_place_other_fill` fades the second lamp in only for a body inside the lens
## frustum. If that gate is effectively never satisfied, the lamp is dead code:
## it costs a node and a per-frame test and lights nothing, and any improvement
## measured in a two-shot came from the other lamp instead. That is worth knowing
## exactly, so this records the MAXIMUM energy the second lamp reaches over a
## whole scene, per shot kind, together with the frame-space position of the body
## it is aiming at.
##
##   & $g --path <proj> -s probe_fill2_reach.gd

const SAVE_REL := "user://season1.json"
const BACKUP_REL := "user://fill2reach_backup.json"

var _main: Node3D
var _dir: Director
var _cam: Camera3D


func _initialize() -> void:
	await _run()
	quit()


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

	var stats := {}
	var guard := 0
	while _dir.active and guard < 1400:
		guard += 1
		Input.action_press("advance")
		await process_frame
		Input.action_release("advance")
		await process_frame
		var f2: SpotLight3D = _dir.get("_fill2")
		var f1: SpotLight3D = _dir.get("_fill")
		if f2 == null or f1 == null:
			break
		var kind := String(_dir._shot_kind)
		if not stats.has(kind):
			stats[kind] = {"max2": 0.0, "max1": 0.0, "n": 0, "frames_on2": 0}
		var s: Dictionary = stats[kind]
		s["n"] = int(s["n"]) + 1
		s["max2"] = maxf(float(s["max2"]), f2.light_energy)
		s["max1"] = maxf(float(s["max1"]), f1.light_energy)
		if f2.light_energy > 0.05:
			s["frames_on2"] = int(s["frames_on2"]) + 1
	Input.action_release("advance")
	print("--- max lamp output per shot kind ---")
	for k in stats.keys():
		var s: Dictionary = stats[k]
		print("%-8s frames=%4d  L1 max=%.2f  L2 max=%.2f  frames L2>0.05: %d" % [
			String(k), int(s["n"]), float(s["max1"]), float(s["max2"]),
			int(s["frames_on2"])])
	_restore()


func _restore() -> void:
	if FileAccess.file_exists(BACKUP_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(BACKUP_REL),
			ProjectSettings.globalize_path(SAVE_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(BACKUP_REL))