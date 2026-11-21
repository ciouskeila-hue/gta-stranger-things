extends SceneTree
## In a two-person cutscene, how bright is EACH person actually rendered?
##
## The face lamp lights one face: whichever the shot is about. The other person
## is still in the picture — the listener in an over-the-shoulder, the speaker
## standing beside the lens in a reaction — and nothing aims light at them. The
## open question is whether that figure reads as a dark unlit body or whether
## what looks black in the footage is the building behind them.
##
## This measures it instead of arguing: for every shot kind, project BOTH rigs
## into the frame and report the mean luminance of a head-sized box on each,
## with the lamp on and off. A rig outside the frame is reported as such, since
## "a dark shape in the corner" and "the wall in shadow" are different defects.
##
## Windowed (needs a real frame). Writes its own folder.
##
##   & $g --path <proj> -s probe_two_shot_exposure.gd

const OUT := "res://shots/twoshot"
const SAVE_REL := "user://season1.json"
const BACKUP_REL := "user://twoshot_backup.json"

var _main: Node3D
var _dir: Director
var _cam: Camera3D


func _luma(img: Image, r: Rect2i) -> float:
	var acc := 0.0
	var n := 0
	for y in range(maxi(0, r.position.y), mini(img.get_height(), r.position.y + r.size.y)):
		for x in range(maxi(0, r.position.x), mini(img.get_width(), r.position.x + r.size.x)):
			var c := img.get_pixel(x, y)
			acc += c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
			n += 1
	return -1.0 if n == 0 else acc / float(n)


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


## Head-sized box around a rig's face, in IMAGE pixels (unproject_position is in
## the 1600x900 design space under `canvas_items` stretch).
func _head_box(subj: Node3D, img: Image) -> Rect2i:
	var vp: Vector2 = _cam.get_viewport().get_visible_rect().size
	var s := Vector2(float(img.get_width()) / maxf(vp.x, 1.0),
		float(img.get_height()) / maxf(vp.y, 1.0))
	var face: Vector3 = _dir.call("_face_point", subj)
	var h := float(subj.get("height"))
	var a: Vector2 = _cam.unproject_position(face + Vector3(0, h * 0.06, 0)) * s
	var b: Vector2 = _cam.unproject_position(face - Vector3(0, h * 0.06, 0)) * s
	var half := int(clampf(absf(a.y - b.y), 6.0, 200.0))
	var c: Vector2 = _cam.unproject_position(face) * s
	var x0 := clampi(int(c.x) - half, 0, maxi(0, img.get_width() - 2 * half - 1))
	var y0 := clampi(int(c.y) - half, 0, maxi(0, img.get_height() - 2 * half - 1))
	return Rect2i(x0, y0, half * 2, half * 2)


func _who(subj: Node3D) -> String:
	if subj == null:
		return "none"
	return String(subj.get("rig_id"))


## Does the camera's own frustum contain this point? The same test the director
## would use to decide whether a lamp on this person is worth having.
func _in_frame(subj: Node3D) -> bool:
	if subj == null:
		return false
	var face: Vector3 = _dir.call("_face_point", subj)
	if _cam.is_position_behind(face):
		return false
	return _cam.is_position_in_frustum(face)


func _report(tag: String, hero: Node3D, other: Node3D) -> void:
	var hero_in := _in_frame(hero)
	var other_in := _in_frame(other)
	var img: Image = await _grab()
	var hb: Rect2i = _head_box(hero, img) if hero_in else Rect2i()
	var ob: Rect2i = _head_box(other, img) if other_in else Rect2i()
	var hl := _luma(img, hb) if hero_in else -1.0
	var ol := _luma(img, ob) if other_in else -1.0
	img.save_png(ProjectSettings.globalize_path(OUT.path_join("%s.png" % tag)))
	print("%-26s shot=%-8s hero=%-6s in=%-5s luma=%s   other=%-6s in=%-5s luma=%s" % [
		tag, String(_dir._shot_kind), _who(hero), str(hero_in),
		("---" if hl < 0.0 else "%.3f" % hl), _who(other), str(other_in),
		("---" if ol < 0.0 else "%.3f" % ol)])
	if hero_in:
		print("    hero box=%s [%d/255]   other box=%s [%d/255]" % [
			str(hb), int(hl * 255.0), str(ob), int(maxf(ol, 0.0) * 255.0)])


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
	print("mission=%s lines=%d" % [String(mission.get("id", "")),
		(mission.get("scene", []) as Array).size()])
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

	# Walk the scene, stopping once on each shot kind that has BOTH bodies up.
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
		var hero: Node3D = player.rig
		var other: Node3D = _dir.other_rig
		if other == null:
			continue
		# Only sample a frame where a line is on screen and both are present.
		if not bool(_dir.talking.get("hero", false)) and not bool(_dir.talking.get("other", false)):
			continue
		_freeze()
		for i in 26:
			_freeze()
			await process_frame
		# Lamp OFF, then ON, on the SAME frozen frame.
		_dir.set("face_fill", false)
		for i in 60:
			_freeze()
			await process_frame
		await _report("%s_off" % kind, hero, other)
		_dir.set("face_fill", true)
		for i in 60:
			_freeze()
			await process_frame
		await _report("%s_on" % kind, hero, other)
		done[kind] = true
		# Un-freeze so the director can advance to the next kind.
		_dir.set("_timer", 0.0)
	Input.action_release("advance")
	print("shot kinds sampled=%s" % str(done.keys()))
	_restore()


func _restore() -> void:
	if FileAccess.file_exists(BACKUP_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(BACKUP_REL),
			ProjectSettings.globalize_path(SAVE_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(BACKUP_REL))
