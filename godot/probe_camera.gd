extends SceneTree
## Photograph the conversation shot plan: the establishing WIDE at the open, the
## over-the-shoulder singles while each person talks, and the tight REACTION cut
## on the listener. One frame per shot kind plus the measured shot list, so
## "the scene is not a static screenshot" is a recording rather than a claim.

const OUT := "res://shots/camera"
const MISSION := "m13"

var _vp: SubViewport
var _main: Node3D
var _log: FileAccess


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	_log = FileAccess.open(ProjectSettings.globalize_path("res://camera_probe.log"), FileAccess.WRITE)
	# Start from a clean season. Story auto-redirects probes to
	# user://harness_season1.json, and that file PERSISTS between probe runs — the
	# first run of this very probe played m13 to the end and wrote it done, so
	# every later run found the errand already finished and refused to trigger.
	for k in ["", ".bak", ".tmp"]:
		var hp := ProjectSettings.globalize_path("user://harness_season1.json" + k)
		if FileAccess.file_exists(hp):
			DirAccess.remove_absolute(hp)
	_vp = SubViewport.new()
	_vp.size = Vector2i(1280, 720)
	_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_vp.own_world_3d = true
	get_root().add_child(_vp)
	_main = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	_vp.add_child(_main)
	await _frames(50)

	var m: Dictionary = _main.story.by_id(MISSION)
	if m.is_empty():
		_mark("no mission " + MISSION)
		quit()
		return
	# Unlock by CHAPTER, not by id order. The season is 19 chapters of 3 and the
	# ids are interleaved (m43 sits in act 1, m13 in chapter 6), so "mark every id
	# before m13" leaves m13 locked — it only unblocks when the gate of its own
	# chapter, m45, is done.
	var ms: Array = _main.story.missions
	var at := -1
	for i in ms.size():
		if String((ms[i] as Dictionary).get("id", "")) == MISSION:
			at = i
			break
	if at < 0:
		_mark("mission not in the list")
		quit()
		return
	for i in (at / 3) * 3:
		_main.story.done[String((ms[i] as Dictionary).get("id", ""))] = true
	var p: Vector3 = _main.story.marker_world(m)
	_main.player.global_position = p + Vector3(7.0, 0.25, 3.0)
	_main.player.rig.global_position = _main.player.global_position
	_main.player.yaw = atan2(-(p.x - _main.player.global_position.x),
		-(p.z - _main.player.global_position.z))
	await _frames(40)

	_mark("active=%s lines=%d" % [_main.director.active, _main.director._lines.size()])
	if not _main.director.active:
		_mark("trigger did not fire: available=%s" % [
			_main.story.available().map(func(x): return x["id"])])
		quit()
		return

	var seen := {}
	var frames := 0
	var last_kind := ""
	while _main.director.active and frames < 1400:
		await process_frame
		frames += 1
		var kind: String = _main.director._shot_kind
		if kind != last_kind:
			last_kind = kind
			_mark("line %d -> shot %s (push %.2f)" % [
				_main.director._index, kind, _main.director._push])
			# Let the cut settle one frame, then photograph it.
			await _frames(2)
			await _shot("shot_%s_line%d_%s" % [
				kind, _main.director._index,
				"talk" if seen.has(kind) else "first"])
			seen[kind] = true
	_mark("scene ran %d frames; kinds=%s" % [frames, str(seen.keys())])
	_mark("done")
	quit()


func _shot(tag: String) -> void:
	for i in 3:
		await process_frame
	await RenderingServer.frame_post_draw
	var img := _vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
		_mark("shot " + tag)


func _frames(n: int) -> void:
	for i in n:
		await process_frame


func _mark(s: String) -> void:
	print(s)
	if _log:
		_log.store_line(s)
		_log.flush()