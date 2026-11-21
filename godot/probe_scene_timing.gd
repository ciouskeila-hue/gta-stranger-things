extends SceneTree
## Measure the scene clock directly: wall-clock seconds per line, the dt the
## Director actually receives, and the line time it computed. A 4-line scene
## finishing in 42 frames means either dt is huge or the timer is being reset.

const MISSION := "m13"

var _vp: SubViewport
var _main: Node3D
var _log: FileAccess


func _initialize() -> void:
	_log = FileAccess.open(ProjectSettings.globalize_path("res://scene_timing.log"), FileAccess.WRITE)
	_vp = SubViewport.new()
	_vp.size = Vector2i(640, 360)
	_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_vp.own_world_3d = true
	get_root().add_child(_vp)
	_main = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	_vp.add_child(_main)
	for i in 40:
		await process_frame
	var m: Dictionary = _main.story.by_id(MISSION)
	for mm in _main.story.missions:
		if String(mm.get("id", "")) == MISSION:
			break
		_main.story.done[String(mm.get("id", ""))] = true
	var p: Vector3 = _main.story.marker_world(m)
	_main.player.global_position = p + Vector3(7.0, 0.25, 3.0)
	_main.player.rig.global_position = _main.player.global_position
	_main.player.yaw = atan2(-(p.x - _main.player.global_position.x),
		-(p.z - _main.player.global_position.z))
	for i in 40:
		await process_frame
	_mark("active=%s lines=%d" % [_main.director.active, _main.director._lines.size()])
	_mark("available=%s blocked=%s pending=%s dist=%.2f done=%d" % [
		_main.story.available().map(func(x): return x["id"]), _main._blocked_ids.keys(),
		_main._pending, Vector2(_main.player.global_position.x - p.x,
			_main.player.global_position.z - p.z).length(), _main.story.done_count()])
	_mark("scene_pid dts: tree=%s" % [Engine.time_scale])
	var t0 := Time.get_ticks_msec()
	var last := -1
	var frames := 0
	var dt_sum := 0.0
	var dt_max := 0.0
	var dt_min := 1e9
	while _main.director.active and frames < 2000:
		var before := Time.get_ticks_msec()
		await process_frame
		var now := Time.get_ticks_msec()
		var dt := float(now - before) / 1000.0
		dt_sum += dt
		dt_max = maxf(dt_max, dt)
		dt_min = minf(dt_min, dt)
		frames += 1
		var idx := int(_main.director._index)
		if idx != last:
			last = idx
			_mark("line %d at frame %d, wall %.2fs, timer %.2f of %.2f" % [
				idx, frames, float(now - t0) / 1000.0,
				float(_main.director._timer), float(_main.director._line_time)])
	_mark("scene total wall %.2fs, frames %d, dt avg %.4f min %.4f max %.4f" % [
		float(Time.get_ticks_msec() - t0) / 1000.0, frames,
		dt_sum / maxf(1.0, float(frames)), dt_min, dt_max])
	_mark("done")
	quit()


func _mark(s: String) -> void:
	print(s)
	if _log:
		_log.store_line(s)
		_log.flush()
