extends SceneTree
## The acceptance test, measured on a fresh render instead of the old capture.
##
## `tools/gifenc/darkmap.js` measures the recorded take, which was captured
## before this change, so it can only show the defect and never the fix. This
## renders the same thing live — an over-the-shoulder conversation at dusk, the
## framing the capture was blackest in — and prints the identical statistic
## (share of pixels below 30/255, per quadrant) with the cutscene lamps OFF and
## ON, on the same frozen frame.
##
##   & $g --path <proj> -s probe_darkmap_ab.gd

const OUT := "res://shots/darkab"
const SAVE_REL := "user://season1.json"
const BACKUP_REL := "user://darkab_backup.json"

var _main: Node3D
var _dir: Director
var _cam: Camera3D


func _freeze() -> void:
	_dir.set("_timer", 1.0e6)
	_dir.set("_line_time", 1.0e7)


func _grab() -> Image:
	for i in 3:
		await RenderingServer.frame_post_draw
	var img: Image = get_root().get_texture().get_image()
	if img.get_format() != Image.FORMAT_RGBA8 and img.get_format() != Image.FORMAT_RGB8:
		img.convert(Image.FORMAT_RGBA8)
	return img


func _stats(tag: String, img: Image) -> void:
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
			if l * 255.0 < 30.0:
				dark += 1
				q[k][0] += 1
	print("%-22s dark(<30) %5.1f%%   tl %5.1f%%  tr %5.1f%%  bl %5.1f%%  br %5.1f%%" % [
		tag, 100.0 * dark / float(n),
		100.0 * q["tl"][0] / float(q["tl"][1]),
		100.0 * q["tr"][0] / float(q["tr"][1]),
		100.0 * q["bl"][0] / float(q["bl"][1]),
		100.0 * q["br"][0] / float(q["br"][1])])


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

	# Dusk, not noon: the reported frame is dark, and a noon frame is bright
	# enough that any fill looks unnecessary.
	_main.call("_toggle_night")
	for i in 10:
		await process_frame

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

	# Stop on an over-the-shoulder frame: that is the framing the capture's black
	# lower-right corner came from.
	var guard := 0
	while _dir.active and guard < 800 and String(_dir._shot_kind) != "ots":
		guard += 1
		Input.action_press("advance")
		await process_frame
		Input.action_release("advance")
		await process_frame
	Input.action_release("advance")
	_freeze()
	for i in 40:
		_freeze()
		await process_frame
	print("frozen on shot=%s" % String(_dir._shot_kind))

	_dir.set("face_fill", false)
	for i in 90:
		_freeze()
		await process_frame
	await _stats("ots_night_lamp_off", await _grab())

	_dir.set("face_fill", true)
	for i in 90:
		_freeze()
		await process_frame
	await _stats("ots_night_lamp_on", await _grab())

	_main.call("_toggle_night")
	_restore()


func _restore() -> void:
	if FileAccess.file_exists(BACKUP_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(BACKUP_REL),
			ProjectSettings.globalize_path(SAVE_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(BACKUP_REL))