extends SceneTree
## Photographs the bottom-right minimap in a REAL window (Vulkan needs a surface;
## --headless draws nothing). Boots main.tscn, waits for the HUD, then walks the
## player across town and captures the corner after each move, so the shots prove
## the map follows the hero rather than showing one lucky frame.
##
## Run windowed:
##   Godot_..._console.exe --path C:\Users\pc\gta-web\godot --script res://scripts/minimap_shot.gd

const OUT := "res://shots/minimap"
const SAVE := "user://season1.json"

var _main: Node3D
var _log: FileAccess
var _had := false
var _saved := ""


func _initialize() -> void:
	_had = FileAccess.file_exists(SAVE)
	if _had:
		_saved = FileAccess.get_file_as_string(SAVE)
	get_root().tree_exiting.connect(_restore)
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	_log = FileAccess.open(ProjectSettings.globalize_path("res://minimap_shot.log"),
		FileAccess.WRITE)

	_main = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(_main)
	for i in 90:
		await process_frame

	var mm: Control = _find_minimap(get_root())
	if mm == null:
		_mark("FAIL no Minimap node in the tree")
		_restore()
		quit()
		return
	_mark("minimap found: %s  size=%s  pos=%s  visible=%s" % [mm.get_path(), mm.size,
		mm.global_position, mm.visible])

	# Spawn view first, then three far-apart corners of the town so the crop has
	# to move a long way between shots.
	var spots := [
		["01_spawn", Vector3(-104, 0.2, -108), 0.0],
		["02_downtown", Vector3(-20, 0.2, -20), 2.2],
		["03_pool", Vector3(90, 0.2, 40), 1.0],
		["04_school", Vector3(200, 0.2, 80), 3.0],
	]
	for s in spots:
		var tag: String = s[0]
		var p: Vector3 = s[1]
		var yaw: float = s[2]
		_main.player.global_position = p
		_main.player.rig.global_position = p
		_main.player.yaw = yaw
		for i in 30:
			await process_frame
		await _shot(tag)
		_dump_corner(tag)

	# Also a real-walk case: hold forward for a second, so the update path is
	# exercised by movement and not only by teleports.
	_main.player.global_position = Vector3(-104, 0.2, -100)
	_main.player.rig.global_position = _main.player.global_position
	await _frames(20)
	await _shot("05_walk_a")
	Input.action_press("move_forward")
	await _frames(120)
	Input.action_release("move_forward")
	await _frames(10)
	_mark("walked to %s" % _main.player.global_position)
	await _shot("05_walk_b")

	# --- cost + toggle ---
	# Vsync is on and this box renders at ~9 fps, so a single A/B pair is one
	# thermal blip away from reporting nonsense. Alternate four times and take the
	# best of each: the minimum is the run least disturbed by other work on the
	# machine, which is what isolates the minimap's own cost.
	var mm2: Control = _find_minimap(get_root())
	var on_ms: Array[float] = []
	var off_ms: Array[float] = []
	for i in 4:
		mm2.set("_shown", true)
		await _frames(6)
		on_ms.append(await _time_frames(90))
		mm2.set("_shown", false)
		await _frames(6)
		off_ms.append(await _time_frames(90))
	mm2.set("_shown", true)
	await _frames(6)
	_mark("frame time: minimap drawn min %.2f ms %s" % [on_ms.min(), str(on_ms)])
	_mark("frame time: minimap hidden min %.2f ms %s" % [off_ms.min(), str(off_ms)])
	await _shot("06_after_toggle_back")

	# Window resize: the bottom-right anchor must hold at another size. The
	# project uses stretch mode canvas_items, so the canvas stays 1600x900 and the
	# screenshot is scaled; the crop below goes through the canvas transform
	# rather than assuming UI pixels are screen pixels.
	get_root().size = Vector2i(1280, 720)
	await _frames(20)
	var m3: Control = _find_minimap(get_root())
	_mark("after resize to %s: canvas=%s minimap canvas pos=%s size=%s" % [get_root().size,
		m3.get_viewport_rect().size, m3.global_position, m3.size])
	await _shot("07_resized")
	get_root().size = Vector2i(1600, 900)
	await _frames(10)

	# --- the real M key, not the private _shown field ---
	var before: bool = bool(mm2.get("_shown"))
	_press_m()
	await _frames(8)
	_mark("M pressed: shown %s -> %s" % [before, bool(mm2.get("_shown"))])
	await _shot("08_m_off")
	_press_m()
	await _frames(8)
	_mark("M again: shown -> %s" % bool(mm2.get("_shown")))

	# --- cutscene: hidden while the camera is locked, back afterwards ---
	var cam := _main.get("camera") as Camera3D
	cam.set_meta("locked", true)
	await _frames(8)
	_mark("camera locked: scene_running=%s" % mm2.call("_scene_running"))
	await _shot("09_cutscene")
	cam.set_meta("locked", false)
	await _frames(8)
	_mark("camera unlocked: scene_running=%s shown=%s" % [mm2.call("_scene_running"),
		bool(mm2.get("_shown"))])
	await _shot("10_after_cutscene")

	# --- full-screen map draws OVER the minimap (the browser's order) ---
	_main.hud.toggle_map()
	_main.hud.refresh_map(_main.player.global_position)
	await _frames(10)
	await _shot("11_fullmap_over")
	_main.hud.toggle_map()
	await _frames(6)
	await _shot("12_after_fullmap")

	_mark("done")
	_restore()
	quit()


func _frames(n: int) -> void:
	for i in n:
		await process_frame


## A synthetic M key through the real input path, so the toggle is tested the way
## a player presses it rather than by poking the private field.
func _press_m() -> void:
	var ev := InputEventKey.new()
	ev.physical_keycode = KEY_M
	ev.keycode = KEY_M
	ev.pressed = true
	Input.parse_input_event(ev)
	var up := InputEventKey.new()
	up.physical_keycode = KEY_M
	up.keycode = KEY_M
	up.pressed = false
	Input.parse_input_event(up)


## Average frame time over n frames, in milliseconds. Uses the engine clock
## around a fixed frame count; vsync is on, so this measures the whole pipeline
## against a 16.67 ms budget rather than an isolated draw.
func _time_frames(n: int) -> float:
	var t0 := Time.get_ticks_usec()
	for i in n:
		await process_frame
	var t1 := Time.get_ticks_usec()
	return float(t1 - t0) / float(n) / 1000.0


func _find_minimap(n: Node) -> Control:
	if n.get_script() == load("res://scripts/minimap.gd"):
		return n as Control
	for c in n.get_children():
		var r: Control = _find_minimap(c)
		if r != null:
			return r
	return null


## Screenshot the whole window and record the minimap's own corner as a separate
## crop, so the corner can be inspected at 1:1 without hunting in a 1600x900 PNG.
func _shot(tag: String) -> void:
	await RenderingServer.frame_post_draw
	var img := get_root().get_texture().get_image()
	if img == null:
		_mark("FAIL capture " + tag)
		return
	img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + "_full.png")))
	var mm: Control = _find_minimap(get_root())
	if mm != null:
		# Map the Control's rect from canvas space into image pixels, so the crop
		# is right after a window resize too.
		var vp := mm.get_viewport_rect().size
		var k := Vector2(float(img.get_width()) / vp.x, float(img.get_height()) / vp.y)
		var r := Rect2i(Vector2i(mm.global_position * k), Vector2i(mm.size * k))
		r = r.intersection(Rect2i(Vector2i.ZERO, img.get_size()))
		if r.size.x > 0 and r.size.y > 0:
			var crop := img.get_region(r)
			crop.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + "_crop.png")))
			_mark("shot %s full=%s crop=%s" % [tag, img.get_size(), r])
			return
	_mark("shot %s (no crop)" % tag)


## Does the corner actually contain map pixels? Reading the crop back and
## reporting how many pixels differ from the flat backdrop catches the case where
## the Control exists but draws nothing.
func _dump_corner(tag: String) -> void:
	var path := ProjectSettings.globalize_path(OUT.path_join(tag + "_crop.png"))
	if not FileAccess.file_exists(path):
		return
	var img := Image.load_from_file(path)
	if img == null:
		return
	var w := img.get_width()
	var h := img.get_height()
	var non_bg := 0
	var total := w * h
	for y in range(0, h, 2):
		for x in range(0, w, 2):
			var c := img.get_pixel(x, y)
			# backdrop is near-black blue; anything clearly brighter is map art
			if c.r + c.g + c.b > 0.22:
				non_bg += 1
	var sampled := ((h + 1) / 2) * ((w + 1) / 2)
	_mark("  %s: %dx%d  lit samples %d/%d (%.0f%%)" % [tag, w, h, non_bg, sampled,
		100.0 * float(non_bg) / maxf(1.0, float(sampled))])


func _mark(s: String) -> void:
	print(s)
	if _log:
		_log.store_line(s)
		_log.flush()


func _restore() -> void:
	if _had and _saved != "":
		var f := FileAccess.open(ProjectSettings.globalize_path(SAVE), FileAccess.WRITE)
		if f:
			f.store_string(_saved)
			f.close()
	elif not _had and FileAccess.file_exists(ProjectSettings.globalize_path(SAVE)):
		DirAccess.remove_absolute(ProjectSettings.globalize_path(SAVE))

