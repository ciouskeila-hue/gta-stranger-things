extends SceneTree
## Photographs one conversation properly: forces the game to a mission with two
## speakers, walks into the marker, and takes shots during the first, middle and
## last line. Also samples the jaw bone every few frames, because "the mouth
## moves" is the requirement and a screenshot cannot prove motion.

const OUT := "res://shots/scene"
const MISSION := "m13"   # 朋友 — Mike and Eleven talk

var _vp: SubViewport

var _main: Node3D
var _log: FileAccess

## This tool marks 39 missions done in memory and then plays m13 to completion,
## which calls story.complete() -> save_progress() and writes the player's real
## save with 40 errands already finished. Snapshot it and put it back — once
## before any yield, and again from tree_exiting so an early return cannot leak
## a bogus season.
const SAVE := "user://season1.json"

var _had_save := false
var _saved := ""


func _initialize() -> void:
	get_root().tree_exiting.connect(_restore_save)
	_had_save = FileAccess.file_exists(SAVE)
	if _had_save:
		_saved = FileAccess.get_file_as_string(SAVE)
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	_log = FileAccess.open(ProjectSettings.globalize_path("res://scene_shot.log"), FileAccess.WRITE)
	# A SubViewport of our own, so the capture does not depend on the game
	# window having a live surface.
	_vp = SubViewport.new()
	_vp.size = Vector2i(1280, 720)
	_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_vp.own_world_3d = true
	get_root().add_child(_vp)
	var ps: PackedScene = load("res://scenes/main.tscn")
	_main = ps.instantiate()
	_vp.add_child(_main)
	await _frames(45)

	var m: Dictionary = _main.story.by_id(MISSION)
	if m.is_empty():
		_mark("mission %s missing" % MISSION)
		quit()
		return
	# Unlock it by marking every earlier mission done, in memory only. The trigger
	# fires for story.next_mission(), so finishing only this mission's `requires`
	# would leave the marker inert behind twenty unfinished missions.
	for mm in _main.story.missions:
		if String(mm.get("id", "")) == MISSION:
			break
		_main.story.done[String(mm.get("id", ""))] = true

	var p: Vector3 = _main.story.marker_world(m)
	_main.player.global_position = p + Vector3(8.0, 0.2, 3.0)
	_main.player.rig.global_position = _main.player.global_position
	# Put the camera behind the hero looking at the marker, then let the trigger
	# take over.
	_main.player.yaw = atan2(-(p.x - _main.player.global_position.x),
		-(p.z - _main.player.global_position.z))
	await _frames(40)

	_mark("active=%s solo=%s lines=%d" % [
		_main.director.active, _main.director.solo, _main.director._lines.size()])
	_mark("available=%s blocked=%s pending=%s" % [
		_main.story.available().map(func(m): return m["id"]),
		_main._blocked_ids.keys(), _main._pending])
	_mark("dist=%.2f sight=%s vehicle=%s map=%s done=%d" % [
		Vector2(_main.player.global_position.x - p.x,
			_main.player.global_position.z - p.z).length(),
		_main._sightline(_main.player.global_position + Vector3(0, 1.2, 0),
			p + Vector3(0, 1.2, 0)),
		_main.player.in_vehicle != null, _main.hud.map_root.visible,
		_main.story.done_count()])
	if not _main.director.active:
		_mark("trigger did not fire; player at %s, marker at %s" % [
			str(_main.player.global_position), str(p)])
		quit()
		return
	await _shot("10_enter")
	_mark("BY WHO: player rig=%s at %s | other rig=%s at %s | cam %s | sep=%.2f" % [
		_main.player.rig.rig_id, str(_main.player.global_position),
		_main.director.other_rig.rig_id if _main.director.other_rig else "none",
		str(_main.director.other_rig.global_position) if _main.director.other_rig else "-",
		str(_main.camera.global_position),
		_main.player.global_position.distance_to(
			_main.director.other_rig.global_position) if _main.director.other_rig else -1.0])

	# Sample the mouth while the hero speaks, and the hand while gesturing.
	# The jaw bone's own origin does not move when the jaw rotates — the thing
	# that moves is jaw_end — so the mouth is measured on the jaw's tip, not on
	# its pivot.
	var jaw_samples: Array[float] = []
	var hand_samples: Array[float] = []
	var oj: Array[float] = []
	var oh: Array[float] = []
	var other: Node3D = null
	var shot_mid := false
	var shot_other := false
	var frames := 0
	var last_line := -1
	while _main.director.active and frames < 900:
		await process_frame
		frames += 1
		# Log the line changes with their wall-clock. A 4-line scene finishing in
		# 51 frames means the director is advancing far faster than its own read
		# time, and the harness has to show that rather than quietly photographing
		# a scene that already ended.
		if int(_main.director._index) != last_line:
			last_line = int(_main.director._index)
			_mark("line %d at frame %d, timer %.2f of %.2f, fps dt %.3f" % [
				last_line, frames, float(_main.director._timer),
				float(_main.director._line_time), 1.0 / maxf(Engine.get_frames_per_second(), 1.0)])
		if frames % 4 == 0:
			jaw_samples.append(_jaw_open(_main.player.rig))
			hand_samples.append(_bone_y("hand_r", _main.player.rig))
			# The listener is freed by finish() the moment the last line ends, so
			# it has to be re-resolved every frame rather than held: a saved
			# reference reads zeros for the tail of the scene.
			other = _main.director.other_rig
			if other and is_instance_valid(other) and not other.is_queued_for_deletion():
				oj.append(_jaw_open(other))
				oh.append(_bone_y("hand_l", other))
		if not shot_mid and frames > 60:
			shot_mid = true
			await _shot("11_mid_line")
		# Photograph the listener while the listener is actually speaking. The
		# earlier version took this shot after the loop had exited, by which point
		# finish() had already begun shrinking the rig away.
		if not shot_other and bool(_main.director.talking.get("other", false)) \
				and float(_main.director._timer) < float(_main.director._line_time) - 0.6:
			shot_other = true
			await _shot("12_listener")
	_mark("scene ran %d frames" % frames)
	_mark("hero jaw open %.3f..%.3f   hand r y %.3f..%.3f" % [
		_arr_min(jaw_samples), _arr_max(jaw_samples),
		_arr_min(hand_samples), _arr_max(hand_samples)])
	if oj.size() > 0:
		_mark("other jaw open %.3f..%.3f  hand l y %.3f..%.3f" % [
			_arr_min(oj), _arr_max(oj), _arr_min(oh), _arr_max(oh)])
	else:
		_mark("no listener samples")

	for i in 600:
		await process_frame
		if not _main.director.active:
			break
	_mark("scene ended, done=%d active=%s" % [
		_main.story.done_count(), _main.director.active])
	await _shot("13_after")
	_mark("done")
	_restore_save()
	quit()


## Idempotent: called before quit() and again from tree_exiting.
func _restore_save() -> void:
	var main := ProjectSettings.globalize_path(SAVE)
	if _had_save:
		var f := FileAccess.open(SAVE, FileAccess.WRITE)
		if f:
			f.store_string(_saved)
			f.close()
	elif FileAccess.file_exists(main):
		DirAccess.remove_absolute(main)
	for k in [".bak", ".tmp"]:
		var p := ProjectSettings.globalize_path(SAVE + k)
		if FileAccess.file_exists(p):
			DirAccess.remove_absolute(p)


## Bone position in the rig's own space; comparing Y over time shows whether the
## bone actually moves, independent of camera and lighting.
func _bone_y(bone: String, rig: Node3D) -> float:
	if rig == null or rig.skel == null:
		return 0.0
	var idx: int = rig.skel.find_bone(bone)
	if idx < 0:
		return 0.0
	rig.skel.force_update_all_bone_transforms()
	return rig.skel.get_bone_global_pose(idx).origin.y


## Open amount actually applied to the rig's jaw this frame, 0..1.
func _jaw_open(rig: Node3D) -> float:
	if rig == null:
		return 0.0
	return float(rig._jaw)


func _arr_min(a: Array[float]) -> float:
	var m := 1e9
	for v in a:
		m = minf(m, v)
	return m


func _arr_max(a: Array[float]) -> float:
	var m := -1e9
	for v in a:
		m = maxf(m, v)
	return m


func _frames(n: int) -> void:
	for i in n:
		await process_frame


func _shot(tag: String) -> void:
	for i in 4:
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