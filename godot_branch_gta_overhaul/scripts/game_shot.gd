extends SceneTree
## Boots the real main scene inside a SubViewport and photographs it, so the
## assembled game can be looked at without a window. Also walks the player
## toward the first mission marker to prove the proximity trigger fires.

const OUT := "res://shots/game"

var _vp: SubViewport
var _main: Node3D
var _log: FileAccess


const SAVE := "user://season1.json"

var _had_save := false
var _saved := ""


func _initialize() -> void:
	# Walking a mission to completion calls story.complete() -> save_progress(),
	# which writes the player's real save. Snapshot and put it back. The restore
	# also runs from tree_exiting so an early return or an error path cannot leave
	# a half-played season behind (a run that hangs and is force-killed still
	# cannot clean up, so never leave one hanging).
	get_root().tree_exiting.connect(_restore_save)
	_had_save = FileAccess.file_exists(SAVE)
	if _had_save:
		_saved = FileAccess.get_file_as_string(SAVE)
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	_log = FileAccess.open(ProjectSettings.globalize_path("res://game_shot.log"), FileAccess.WRITE)
	_vp = SubViewport.new()
	_vp.size = Vector2i(960, 540)
	_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_vp.own_world_3d = true
	get_root().add_child(_vp)

	var ps: PackedScene = load("res://scenes/main.tscn")
	_main = ps.instantiate()
	_vp.add_child(_main)

	await _frames(60)
	await _shot("01_spawn")

	_mark("hero=%s pos=%s" % [_main.hero_key, _main.player.global_position])
	_mark("objective=%s" % _main.hud.objective_label.text.replace("\n", " / "))

	# Maps: opening it must not disturb the sim.
	_main.hud.toggle_map()
	_main.hud.refresh_map(_main.player.global_position)
	await _frames(6)
	await _shot("02_map")
	_main.hud.toggle_map()

	# Teleport next to the first marker and let the trigger run. Step to 3 m
	# first, then only teleport while the scene has not started: the previous
	# version re-wrote the hero's position every one of the 50 frames AFTER the
	# scene had begun, and the cutscene camera then framed a person who was
	# standing somewhere else on the first gameplay frame.
	var m: Dictionary = _main.story.next_mission()
	var p: Vector3 = _main.story.marker_world(m)
	_mark("next=%s at %s" % [m.get("id", ""), p])
	_main.player.global_position = p + Vector3(3.0, 0.25, 0)
	_main.player.rig.global_position = _main.player.global_position
	for i in 50:
		await process_frame
		if _main.director.active:
			break
		_main.player.global_position = p + Vector3(3.0, 0.25, 0)
		_main.player.rig.global_position = _main.player.global_position
	_mark("director active=%s  subtitle=%s" % [_main.director.active,
		_main.hud.subtitle_text.text])
	await _shot("03_scene_a")
	await _frames(160)
	await _shot("04_scene_b")
	_mark("talking=%s" % str(_main.director.talking))
	# Let the scene run out on its own rather than sleeping a fixed 400 frames:
	# that number happened to land after the whole scene, so "05_after" was a
	# gameplay frame photographed long after the fact. Ending on the scene's own
	# signal keeps the shot meaning what its name says.
	var guard := 0
	while _main.director.active and guard < 900:
		guard += 1
		await process_frame
	_mark("after scene: active=%s done=%s" % [_main.director.active, _main.story.done_count()])
	await _shot("05_after")

	# Hero swap.
	_main._cycle_hero()
	await _frames(45)
	_mark("swapped hero=%s" % _main.hero_key)
	await _shot("06_hero2")

	# Building facade at eye level: the wall colour and roof are the only texture
	# the town has, so check they read at 1.6 m rather than only from above.
	_main.player.global_position = Vector3(-60, 0.2, 40)
	_main.player.rig.global_position = _main.player.global_position
	_main.player.yaw = 2.2
	await _frames(30)
	await _shot("06b_facade")

	# Vehicle: stand next to the first car and get in.
	var car: Vehicle = _main.vehicles[0]
	_main.player.global_position = car.global_position + Vector3(2.0, 0.2, 0.0)
	_main.player.rig.global_position = _main.player.global_position
	await _frames(10)
	_main._toggle_vehicle()
	await _frames(30)
	_mark("in_vehicle=%s" % (_main.player.in_vehicle != null))
	await _shot("07_car")
	# Hold throttle for a second of sim time; the car reads the action map, not
	# raw keys, so pressing the action is enough to drive it.
	Input.action_press("move_forward")
	for i in 120:
		await process_frame
	Input.action_release("move_forward")
	_mark("car speed=%d kmh pos=%s" % [car.speed_kmh(), car.global_position])
	await _shot("08_drive")

	# Night palette.
	_main._toggle_night()
	await _frames(20)
	await _shot("09_night")

	_mark("done")
	_restore_save()
	quit()


## Idempotent: the tool calls it before quit() and the tree calls it again on the
## way out, so it must be safe to run twice.
func _restore_save() -> void:
	var main := ProjectSettings.globalize_path(SAVE)
	if _had_save:
		var f := FileAccess.open(SAVE, FileAccess.WRITE)
		if f:
			f.store_string(_saved)
			f.close()
	elif FileAccess.file_exists(main):
		DirAccess.remove_absolute(main)
	var bak := ProjectSettings.globalize_path(SAVE + ".bak")
	if FileAccess.file_exists(bak):
		DirAccess.remove_absolute(bak)
	var tmp := ProjectSettings.globalize_path(SAVE + ".tmp")
	if FileAccess.file_exists(tmp):
		DirAccess.remove_absolute(tmp)


func _frames(n: int) -> void:
	for i in n:
		await process_frame


func _shot(tag: String) -> void:
	for i in 3:
		await process_frame
	await RenderingServer.frame_post_draw
	var img := _vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
		_mark("shot " + tag)
	else:
		_mark("shot FAILED " + tag)


func _mark(s: String) -> void:
	print(s)
	if _log:
		_log.store_line(s)
		_log.flush()