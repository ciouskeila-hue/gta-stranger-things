extends SceneTree
## Photographs a SOLO scene at each of its framings, so the new shot ladder can be
## judged by eye rather than by its distance numbers.
##
## The three framings are 4.4 m / 2.0 m / 1.15 m from the hero's head at 32 / 34 /
## 26 degrees. Numbers prove the ladder exists; only a picture proves it reads as
## a film rather than as three arbitrary distances.
##
##   & $g --path <proj> -s probe_solo_shots.gd

const OUT := "res://shots/solo"
const MISSION := "m19"

var _vp: SubViewport
var _main: Node3D
var _log: FileAccess
var _seen := {}
var _n := 0


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	_log = FileAccess.open(ProjectSettings.globalize_path("res://solo_shots.log"),
		FileAccess.WRITE)
	_vp = SubViewport.new()
	_vp.size = Vector2i(960, 540)
	_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_vp.own_world_3d = true
	get_root().add_child(_vp)
	_main = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	_vp.add_child(_main)
	await _frames(45)
	_main.call("freeze_quality", 0.85, 2)
	if bool(_main.get("night")):
		_main.call("_toggle_night")

	var m: Dictionary = _main.story.by_id(MISSION)
	if m.is_empty():
		_mark("mission missing")
		quit()
		return
	var want := String(m.get("hero", ""))
	if want != "" and String(_main.player.rig.rig_id) != want:
		_main.call("_swap_hero", want)
		await _frames(30)
	# Stand the hero at the marker and face the place, then hand over.
	var p: Vector3 = _main.story.marker_world(m)
	_main.player.global_position = p + Vector3(2.6, 0.2, 2.6)
	_main.player.rig.global_position = _main.player.global_position
	await _frames(30)
	# Start the scene directly. The walk-in trigger is what probe_gif_story tests;
	# this one is judging the shot ladder, and a trigger that fails to fire would
	# silently photograph nothing.
	var d = _main.director
	d.call("run_scene", m, _main.player.rig)

	for i in 1400:
		await process_frame
		if not d.active:
			break
		var kind := String(d._solo_kind)
		if kind == "" or _seen.has(kind):
			continue
		# Let the cut settle for a few frames so the picture is not the first
		# frame of a snap.
		await _frames(6)
		_seen[kind] = true
		_n += 1
		var hp: Vector3 = _main.player.rig.call("head_position")
		_mark("%-5s line=%2d  d=%.2f m  fov=%.1f  lens %+.2f above head" % [
			kind, int(d._index),
			_main.camera.global_position.distance_to(hp),
			float(_main.camera.fov),
			_main.camera.global_position.y - hp.y])
		await RenderingServer.frame_post_draw
		var img: Image = _vp.get_texture().get_image()
		if img:
			img.save_png(ProjectSettings.globalize_path(
				OUT.path_join("%02d_%s.png" % [_n, kind])))
			_mark("  shot %02d_%s" % [_n, kind])
		else:
			_mark("  shot FAILED " + kind)
	_mark("framings photographed: %d (%s)" % [_n, ", ".join(_seen.keys())])
	quit()


func _frames(n: int) -> void:
	for i in n:
		await process_frame


func _mark(s: String) -> void:
	print(s)
	if _log:
		_log.store_line(s)
		_log.flush()