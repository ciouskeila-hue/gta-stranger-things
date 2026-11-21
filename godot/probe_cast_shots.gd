extends SceneTree
## Photograph a three-partner scene at each line, so the group can be judged by
## eye: are the extra bodies standing sensibly, is the speaking one framed, and is
## the over-the-shoulder still an over-the-shoulder when the partner stands 3 m
## out on the ring instead of 1.9 m?
##
##   & $g --path <proj> -s probe_cast_shots.gd

const OUT := "res://shots/cast"
const MISSION := "m01"

var _vp: SubViewport
var _log: FileAccess


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	_log = FileAccess.open(ProjectSettings.globalize_path("res://cast_shots.log"),
		FileAccess.WRITE)
	_vp = SubViewport.new()
	_vp.size = Vector2i(960, 540)
	_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_vp.own_world_3d = true
	get_root().add_child(_vp)
	var main: Node3D = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	_vp.add_child(main)
	await _frames(45)
	main.call("freeze_quality", 0.85, 2)
	if bool(main.get("night")):
		main.call("_toggle_night")
	var d = main.director
	var m: Dictionary = main.story.by_id(MISSION)
	if m.is_empty():
		_mark("mission missing")
		quit()
		return
	var want := String(m.get("hero", ""))
	if want != "" and String(main.player.rig.rig_id) != want:
		main.call("_swap_hero", want)
		await _frames(30)
	d.call("run_scene", m, main.player.rig)

	var last := -1
	var n := 0
	for i in 1400:
		await process_frame
		if not d.active:
			break
		var idx := int(d._index)
		if idx == last:
			continue
		last = idx
		# Let the cut settle, then photograph.
		await _frames(8)
		n += 1
		var ls: Array = d._lines
		var who := String((ls[min(idx, ls.size() - 1)] as Dictionary).get("who", ""))
		var d_hero := -1.0
		if d.other_rig and is_instance_valid(d.other_rig):
			d_hero = d.other_rig.global_position.distance_to(main.player.global_position)
		# How many bodies the lens can actually see, and how many lamps are burning.
		# A cast of three lit by one lamp looks exactly like a bug — two silhouettes.
		var in_frame := 0
		var lit := 0
		var lamps: Array = d._fills
		for k in lamps.size():
			if float(d._fills_w[k]) > 0.5:
				lit += 1
		for w in d.cast:
			var r: Node3D = d.cast[w]
			if r != null and is_instance_valid(r):
				var fp: Vector3 = d.call("_face_point", r)
				if not main.camera.is_position_behind(fp) \
						and main.camera.is_position_in_frustum(fp):
					in_frame += 1
		_mark("%02d line %2d who=%-4s kind=%-8s partner=%s d=%.2f fov=%.1f in_frame=%d lit=%d" % [
			n, idx, who, String(d._shot_kind),
			"none" if d.other_rig == null else String(d.other_rig.rig_id),
			d_hero, float(main.camera.fov), in_frame, lit])
		await RenderingServer.frame_post_draw
		var img: Image = _vp.get_texture().get_image()
		if img:
			img.save_png(ProjectSettings.globalize_path(
				OUT.path_join("%02d_%s.png" % [n, who])))
	_mark("shots: %d" % n)
	quit()


func _frames(n: int) -> void:
	for i in n:
		await process_frame


func _mark(s: String) -> void:
	print(s)
	if _log:
		_log.store_line(s)
		_log.flush()