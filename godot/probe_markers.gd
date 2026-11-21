extends SceneTree
## Verify the multi-pickup-point behaviour: how many beacons exist, how far the
## player may wander and still pick one up, and that picking one up does not
## re-trigger the same errand on the spot.

var _vp: SubViewport
var _main: Node3D


func _initialize() -> void:
	get_root().tree_exiting.connect(_restore)
	_had = FileAccess.file_exists(SAVE)
	if _had:
		_saved = FileAccess.get_file_as_string(SAVE)
	_vp = SubViewport.new()
	_vp.size = Vector2i(960, 540)
	_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_vp.own_world_3d = true
	get_root().add_child(_vp)
	_main = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	_vp.add_child(_main)
	for i in 60:
		await process_frame

	# Open the season to the point where several errands are unlocked at once.
	for m in _main.story.missions:
		_main.story.done[String(m.get("id", ""))] = true
	for k in ["m01", "m02", "m03", "m04", "m05"]:
		_main.story.done.erase(k)
	_main._place_marker()
	await process_frame
	print("available=%d beacons=%d" % [_main.story.available().size(), _main._beacons.size()])

	# Walk to the SECOND errand's marker and confirm the scene that starts is
	# that errand, not the first one in list order.
	var avail: Array = _main.story.available()
	if avail.size() < 2:
		print("only %d available, cannot test the second" % avail.size())
		quit()
		return
	var target: Dictionary = avail[1]
	var p: Vector3 = _main.story.marker_world(target)
	print("walking to %s (%s) at %s" % [target["id"], target.get("title"), p])
	_main.player.global_position = p + Vector3(6, 0.3, 4)
	_main.player.rig.global_position = _main.player.global_position
	for i in 35:
		await process_frame
	print("director active=%s pending=%s (expected %s)" % [
		_main.director.active, _main._pending, target["id"]])

	# Finish the scene and confirm it does NOT restart under the hero.
	if _main.director.active:
		_main.director.finish()
	for i in 30:
		await process_frame
	print("after finish: pending=%s blocked=%s active=%s" % [
		_main._pending, _main._blocked_ids.keys(), _main.director.active])
	for i in 60:
		await process_frame
	print("60 frames later under the same marker: active=%s pending=%s" % [
		_main.director.active, _main._pending])
	_restore()
	quit()


const SAVE := "user://season1.json"
var _had := false
var _saved := ""


func _restore() -> void:
	var path := ProjectSettings.globalize_path(SAVE)
	if _had:
		var f := FileAccess.open(SAVE, FileAccess.WRITE)
		if f:
			f.store_string(_saved)
			f.close()
	elif FileAccess.file_exists(path):
		DirAccess.remove_absolute(path)
	for s in [".bak", ".tmp"]:
		var q := ProjectSettings.globalize_path(SAVE + s)
		if FileAccess.file_exists(q):
			DirAccess.remove_absolute(q)