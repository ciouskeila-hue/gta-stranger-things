extends SceneTree
## What IS the dark mass in the lower-right of a cutscene frame?
##
## The captured take shows a large near-black region across the lower right of a
## reaction shot. Two very different defects produce that:
##
##   * an unlit PERSON standing between the lens and the subject, which is a
##     lighting failure this project can fix; or
##   * a building, a shop window, or shadowed ground, which is the night
##     exposure and has nothing to do with character lighting.
##
## Luminance alone cannot tell them apart, and an over-large "head box" sampling
## mostly background will make either answer look plausible. So this asks the
## physics: cast rays through the dark region and print what they HIT. A node
## that is a Rig means an unlit body; a StaticBody or the ground means scenery.
##
## It also projects each rig into the frame, so "the listener is in the corner"
## is a measurement rather than an impression.
##
## Windowed. Own output folder.
##
##   & $g --path <proj> -s probe_two_shot_rays.gd

const OUT := "res://shots/tsrays"
const SAVE_REL := "user://season1.json"
const BACKUP_REL := "user://tsrays_backup.json"

var _main: Node3D
var _dir: Director
var _cam: Camera3D
var _space: PhysicsDirectSpaceState3D


func _freeze() -> void:
	_dir.set("_timer", 1.0e6)
	_dir.set("_line_time", 1.0e7)


## Which rig, if any, is this node part of? Walk up the tree looking for the
## script class, so a hit on a mesh under a Rig counts as that Rig.
func _rig_of(n: Node) -> String:
	var p := n
	var guard := 0
	while p != null and guard < 12:
		if p is Rig:
			return String((p as Rig).rig_id)
		p = p.get_parent()
		guard += 1
	return ""


func _classify(hit: Dictionary) -> String:
	if hit.is_empty():
		return "SKY/nothing"
	var c: Node = hit.get("collider") as Node
	var rig := _rig_of(c)
	if rig != "":
		return "RIG:" + rig
	return "scenery:" + (String(c.name) if c != null else "?")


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


## Screen-space projection helper: design space -> image pixels.
func _px(p: Vector3, img: Image) -> Vector2:
	var vp: Vector2 = _cam.get_viewport().get_visible_rect().size
	var s := Vector2(float(img.get_width()) / maxf(vp.x, 1.0),
		float(img.get_height()) / maxf(vp.y, 1.0))
	return _cam.unproject_position(p) * s


## Head-sized box: ~1/8 of body height either side of the mouth, which is a head.
func _head_box(subj: Node3D, img: Image) -> Rect2i:
	var face: Vector3 = _dir.call("_face_point", subj)
	var h := float(subj.get("height"))
	var a: Vector2 = _px(face + Vector3(0, h * 0.075, 0), img)
	var b: Vector2 = _px(face - Vector3(0, h * 0.075, 0), img)
	var half := int(clampf(absf(a.y - b.y) * 0.5, 6.0, 90.0))
	var c: Vector2 = _px(face, img)
	var x0 := clampi(int(c.x) - half, 0, maxi(0, img.get_width() - 2 * half - 1))
	var y0 := clampi(int(c.y) - half, 0, maxi(0, img.get_height() - 2 * half - 1))
	return Rect2i(x0, y0, half * 2, half * 2)


func _shoot(px: Vector2, img: Image) -> String:
	var vp: Vector2 = _cam.get_viewport().get_visible_rect().size
	var design := px / Vector2(float(img.get_width()) / maxf(vp.x, 1.0),
		float(img.get_height()) / maxf(vp.y, 1.0))
	var from := _cam.project_ray_origin(design)
	var to := from + _cam.project_ray_normal(design) * 60.0
	var q := PhysicsRayQueryParameters3D.create(from, to, 0xFFFFFFFF)
	return _classify(_space.intersect_ray(q))


func _analyze(tag: String) -> void:
	var img: Image = await _grab()
	img.save_png(ProjectSettings.globalize_path(OUT.path_join("%s.png" % tag)))
	var w := img.get_width()
	var h := img.get_height()
	print("=== %s  shot=%s  %dx%d ===" % [tag, String(_dir._shot_kind), w, h])
	# Quadrant dark fraction, same definition as tools/gifenc/darkmap.js (<30/255).
	var quads := {"tl": [0, 0], "tr": [0, 0], "bl": [0, 0], "br": [0, 0]}
	var dark := 0
	var n := 0
	for y in range(0, h, 2):
		for x in range(0, w, 2):
			var c := img.get_pixel(x, y)
			var l := c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
			var k := ("t" if y < h / 2 else "b") + ("l" if x < w / 2 else "r")
			quads[k][1] += 1
			n += 1
			if l < 30.0 / 255.0:
				dark += 1
				quads[k][0] += 1
	print("dark(<30) %.1f%%   tl %.1f%% tr %.1f%% bl %.1f%% br %.1f%%" % [
		100.0 * dark / float(n),
		100.0 * quads["tl"][0] / float(quads["tl"][1]),
		100.0 * quads["tr"][0] / float(quads["tr"][1]),
		100.0 * quads["bl"][0] / float(quads["bl"][1]),
		100.0 * quads["br"][0] / float(quads["br"][1])])
	# Who is in frame, and how bright is their face box?
	for subj in [_main.get("player").rig, _dir.other_rig]:
		if subj == null:
			continue
		var face: Vector3 = _dir.call("_face_point", subj)
		var behind := _cam.is_position_behind(face)
		var in_f := (not behind) and _cam.is_position_in_frustum(face)
		var ndc := ""
		if not behind:
			var v := _px(face, img)
			ndc = "(%.0f,%.0f)" % [v.x, v.y]
		var lum := "---"
		var box := Rect2i()
		if in_f:
			box = _head_box(subj, img)
			lum = "%.3f [%d/255]" % [_luma(img, box), int(_luma(img, box) * 255.0)]
		print("  rig %-7s in_frame=%-5s ndc=%-14s face_luma=%s box=%s" % [
			String(subj.get("rig_id")), str(in_f), ndc, lum, str(box)])
	# What is the dark region made of? Sample a 5x3 lattice in the lower-right,
	# which is where the captured take is blackest.
	print("  lower-right content (what the rays HIT):")
	var rows := []
	for j in 3:
		var row := []
		for i in 5:
			var px := Vector2(w * (0.56 + 0.09 * i), h * (0.60 + 0.13 * j))
			row.append("%s" % _shoot(px, img).replace("scenery:", "S:"))
		rows.append("   " + " | ".join(row))
	for r in rows:
		print(r)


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
	_space = _main.get_world_3d().direct_space_state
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
		for i in 26:
			_freeze()
			await process_frame
		await _analyze(kind)
		done[kind] = true
		_dir.set("_timer", 0.0)
	Input.action_release("advance")
	print("kinds=%s" % str(done.keys()))
	_restore()


func _restore() -> void:
	if FileAccess.file_exists(BACKUP_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(BACKUP_REL),
			ProjectSettings.globalize_path(SAVE_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(BACKUP_REL))