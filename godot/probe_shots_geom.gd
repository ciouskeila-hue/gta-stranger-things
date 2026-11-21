extends SceneTree
## Measure the conversation framing instead of eyeballing it: for every shot,
## print the lens position, both heads, and where each head lands in frames
## (-1..1 across the picture). A shot that "does not show the other person"
## becomes a number: the anchor's NDC x is off the edge or behind the lens.

const MISSION := "m13"

var _vp: SubViewport
var _main: Node3D
var _log: FileAccess


func _initialize() -> void:
	_log = FileAccess.open(ProjectSettings.globalize_path("res://shots_geom.log"), FileAccess.WRITE)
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
	for i in 50:
		await process_frame
	var m: Dictionary = _main.story.by_id(MISSION)
	var ms: Array = _main.story.missions
	var at := -1
	for i in ms.size():
		if String((ms[i] as Dictionary).get("id", "")) == MISSION:
			at = i
			break
	for i in (at / 3) * 3:
		_main.story.done[String((ms[i] as Dictionary).get("id", ""))] = true
	var p: Vector3 = _main.story.marker_world(m)
	_main.player.global_position = p + Vector3(7.0, 0.25, 3.0)
	_main.player.rig.global_position = _main.player.global_position
	_main.player.yaw = atan2(-(p.x - _main.player.global_position.x),
		-(p.z - _main.player.global_position.z))
	for i in 40:
		await process_frame

	var cam: Camera3D = _main.camera
	var last := ""
	var frames := 0
	while _main.director.active and frames < 1400:
		await process_frame
		frames += 1
		var d = _main.director
		var kind: String = d._shot_kind
		var other: Node3D = d.other_rig
		if other == null or not is_instance_valid(other):
			continue
		var hh: Vector3 = _main.player.rig.head_position()
		var oh: Vector3 = other.head_position()
		var tag := "%s" % kind
		if tag == last:
			continue
		last = tag
		var sh := cam.unproject_position(hh)
		var so := cam.unproject_position(oh)
		var vp := Vector2(_vp.size)
		var dh := cam.global_position.distance_to(hh)
		var do_ := cam.global_position.distance_to(oh)
		_mark("%s line %d | cam=%s" % [kind, d._index, str(cam.global_position.snapped(Vector3.ONE * 0.01))])
		_mark("   hero head=%s  dist %.2f  screen (%.0f,%.0f) ndc (%.2f,%.2f)" % [
			str(hh.snapped(Vector3.ONE * 0.01)), dh, sh.x, sh.y,
			sh.x / vp.x * 2.0 - 1.0, sh.y / vp.y * 2.0 - 1.0])
		_mark("   other head=%s dist %.2f  screen (%.0f,%.0f) ndc (%.2f,%.2f)" % [
			str(oh.snapped(Vector3.ONE * 0.01)), do_, so.x, so.y,
			so.x / vp.x * 2.0 - 1.0, so.y / vp.y * 2.0 - 1.0])
		var front_h: bool = cam.is_position_in_frustum(hh)
		var front_o: bool = cam.is_position_in_frustum(oh)
		_mark("   in frustum: hero=%s other=%s   fov=%.1f" % [front_h, front_o, cam.fov])
	_mark("done, %d frames" % frames)
	quit()


func _mark(s: String) -> void:
	print(s)
	if _log:
		_log.store_line(s)
		_log.flush()