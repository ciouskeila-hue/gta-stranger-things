extends SceneTree
## The defect the captured take actually shows: a night conversation's reaction
## shot with a third of the frame near-black.
##
## The daylight ots frame is almost entirely bright (1% below 30/255), so it
## cannot reproduce what the footage shows. This runs the same scene with the
## night lighting path and the same quadrant measurement the capture tool uses,
## with the lamps on and off, so the fix is judged on the frame it was reported
## against and not on a convenient one.
##
##   & $g --path <proj> -s probe_night_two_shot.gd

const OUT := "res://shots/nighttwo"
const SAVE_REL := "user://season1.json"
const BACKUP_REL := "user://nighttwo_backup.json"

var _main: Node3D
var _dir: Director
var _cam: Camera3D


func _grab() -> Image:
	for i in 3:
		await RenderingServer.frame_post_draw
	var img: Image = get_root().get_texture().get_image()
	if img.get_format() != Image.FORMAT_RGBA8 and img.get_format() != Image.FORMAT_RGB8:
		img.convert(Image.FORMAT_RGBA8)
	return img


func _freeze() -> void:
	_dir.set("_timer", 1.0e6)
	_dir.set("_line_time", 1.0e7)


func _dark(tag: String, img: Image) -> void:
	img.save_png(ProjectSettings.globalize_path(OUT.path_join("%s.png" % tag)))
	var w := img.get_width()
	var h := img.get_height()
	var q := {"tl": [0, 0], "tr": [0, 0], "bl": [0, 0], "br": [0, 0]}
	var dark := 0
	var n := 0
	for y in range(0, h, 2):
		for x in range(0, w, 2):
			var c := img.get_pixel(x, y)
			var l := c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
			var k := ("t" if y < h / 2 else "b") + ("l" if x < w / 2 else "r")
			q[k][1] += 1
			n += 1
			if l < 30.0 / 255.0:
				dark += 1
				q[k][0] += 1
	print("%-16s dark(<30) %5.1f%%   tl %5.1f%%  tr %5.1f%%  bl %5.1f%%  br %5.1f%%" % [
		tag, 100.0 * dark / float(n),
		100.0 * q["tl"][0] / float(q["tl"][1]),
		100.0 * q["tr"][0] / float(q["tr"][1]),
		100.0 * q["bl"][0] / float(q["bl"][1]),
		100.0 * q["br"][0] / float(q["br"][1])])
	# Where each body's face sits, in image pixels, and how bright it renders.
	for subj in [_main.get("player").rig, _dir.other_rig]:
		if subj == null:
			continue
		var face: Vector3 = _dir.call("_face_point", subj)
		if _cam.is_position_behind(face):
			print("    %-7s behind lens" % String(subj.get("rig_id")))
			continue
		var vp: Vector2 = _cam.get_viewport().get_visible_rect().size
		var s := Vector2(float(w) / maxf(vp.x, 1.0), float(h) / maxf(vp.y, 1.0))
		var p: Vector2 = _cam.unproject_position(face) * s
		var box := 24
		var x0 := clampi(int(p.x) - box, 0, maxi(0, w - 2 * box - 1))
		var y0 := clampi(int(p.y) - box, 0, maxi(0, h - 2 * box - 1))
		var acc := 0.0
		var cnt := 0
		var clip := 0
		var hist: Array = []
		for yy in range(y0, y0 + box * 2):
			for xx in range(x0, x0 + box * 2):
				var c := img.get_pixel(xx, yy)
				var l := c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
				acc += l
				hist.append(l)
				if l >= 250.0 / 255.0:
					clip += 1
				cnt += 1
		hist.sort()
		var p50: float = float(hist[int(hist.size() * 0.5)]) if hist.size() > 0 else 0.0
		var p90: float = float(hist[int(hist.size() * 0.9)]) if hist.size() > 0 else 0.0
		print("    %-7s px=(%4d,%4d) mean=%3d p50=%3d p90=%3d clip=%.1f%%" % [
			String(subj.get("rig_id")), int(p.x), int(p.y),
			int(acc / maxf(cnt, 1) * 255.0), int(p50 * 255.0), int(p90 * 255.0),
			100.0 * clip / maxf(cnt, 1)])


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	if FileAccess.file_exists(SAVE_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(SAVE_REL),
			ProjectSettings.globalize_path(BACKUP_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(SAVE_REL))
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))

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
	# NIGHT. This is the exposure the report is about.
	_main.call("_toggle_night")
	for i in 10:
		await process_frame

	if story.available().is_empty():
		story.done.clear()
	var mission := {}
	for m in story.missions:
		var sc: Array = (m as Dictionary).get("scene", [])
		if sc.size() < 6:
			continue
		var who := {}
		for l in sc:
			var w := String((l as Dictionary).get("who", ""))
			if w != "":
				who[w] = true
		if who.size() >= 2:
			mission = m
			break
	if mission.is_empty():
		print("no two-voice mission")
		_restore()
		return
	var marker: Vector3 = story.marker_world(mission)
	print("mission=%s night=on" % String(mission.get("id", "")))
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

	var done := {}
	var guard := 0
	while _dir.active and guard < 900 and done.size() < 3:
		guard += 1
		Input.action_press("advance")
		await process_frame
		Input.action_release("advance")
		await process_frame
		var kind := String(_dir._shot_kind)
		if done.has(kind):
			continue
		if not bool(_dir.talking.get("hero", false)) and not bool(_dir.talking.get("other", false)):
			continue
		_freeze()
		for i in 30:
			_freeze()
			await process_frame
		_dir.set("face_fill", false)
		for i in 70:
			_freeze()
			await process_frame
		await _dark("%s_off" % kind, await _grab())
		_dir.set("face_fill", true)
		for i in 70:
			_freeze()
			await process_frame
		await _dark("%s_on" % kind, await _grab())
		done[kind] = true
		_dir.set("_timer", 0.0)
	Input.action_release("advance")
	_main.call("_toggle_night")
	print("kinds=%s" % str(done.keys()))
	_restore()


func _restore() -> void:
	if FileAccess.file_exists(BACKUP_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(BACKUP_REL),
			ProjectSettings.globalize_path(SAVE_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(BACKUP_REL))