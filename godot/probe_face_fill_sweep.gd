extends SceneTree
## Picks the cutscene face fill's energy and height from rendered frames.
##
## The first working version lit the forehead and left the MOUTH in the shadow
## under the nose, which is the one part of the face this exists to make legible
## ("the mouth must visibly move"). A single number - mean luma over the whole
## head - cannot tell that apart from a good result, so this measures the LOWER
## face (mouth and chin) separately from the upper face and reports both, plus
## the whole-frame average so a setting that lights the street is visible too.
##
## Writes to its own output folder.
##
##   & $g --path <proj> -s probe_face_fill_sweep.gd

const OUT := "res://shots/facefill_sweep"
const SAVE_REL := "user://season1.json"
const BACKUP_REL := "user://facefill_sweep_backup.json"

## energy, extra height above the face for the lamp
const CANDS := [
	[0.0, 0.30],
	[0.55, 0.30],
	[0.80, 0.30],
	[1.10, 0.30],
	[0.80, 0.12],
	[1.10, 0.12],
	[1.10, 0.00],
	[1.40, 0.12],
]

var _main: Node3D
var _dir: Director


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


func _initialize() -> void:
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
	for i in 30:
		await process_frame

	var story: Story = _main.get("story") as Story
	var player: Player = _main.get("player") as Player
	_dir = _main.get("director") as Director
	var cam: Camera3D = _main.get("camera") as Camera3D
	var hud := _main.get("hud") as CanvasLayer
	if hud:
		hud.visible = false
	_main.call("freeze_quality", 1.0, 0)

	var mission := {}
	for m in story.missions:
		var sc: Array = (m as Dictionary).get("scene", [])
		if sc.size() < 4:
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
	player.global_position = marker + Vector3(0.3, 0.3, 14.6)
	player.rig.global_position = player.global_position
	for i in 3:
		await process_frame
	_dir.run_scene(mission, player.rig)
	for i in 20:
		await process_frame
	if _dir.other_rig == null:
		print("no listener")
		_restore()
		quit()
		return
	var guard := 0
	while guard < 600 and not bool(_dir.talking.get("hero", false)):
		Input.action_press("advance")
		await process_frame
		Input.action_release("advance")
		await process_frame
		guard += 1
	_freeze()
	for i in 40:
		_freeze()
		await process_frame

	var subj: Node3D = player.rig
	var face: Vector3 = _dir.call("_face_point", subj)
	var head: Vector3 = subj.call("head_position")
	var h := float(subj.get("height"))

	# Boxes from the projected rig, not hand-placed: the head bone is 0.14 m above
	# the mouth on this rig (1.45 m Mike), so "the face" spans head bone + a
	# fraction of head height either side.
	var up: Vector2 = cam.unproject_position(head + Vector3(0, h * 0.02, 0))
	var lo: Vector2 = cam.unproject_position(face - Vector3(0, h * 0.04, 0))
	var px_per_m := 0.0
	if absf(up.y - lo.y) > 1.0:
		px_per_m = absf(up.y - lo.y) / maxf(head.y + h * 0.02 - (face.y - h * 0.04), 0.001)
	var cx := int((up.x + lo.x) * 0.5)
	var half_w := int(clampf(px_per_m * h * 0.055, 8.0, 120.0))
	var top := int(minf(up.y, lo.y)) - int(half_w * 0.3)
	var bot := int(maxf(up.y, lo.y))
	var mid := (top + bot) / 2
	var upper := Rect2i(cx - half_w, top, half_w * 2, maxi(2, mid - top))
	var lower := Rect2i(cx - half_w, mid, half_w * 2, maxi(2, bot - mid))
	print("mission=%s shot=%s  head bone y=%.3f mouth y=%.3f px_per_m=%.0f" % [
		String(mission.get("id", "")), String(_dir._shot_kind), head.y, face.y, px_per_m])
	print("upper face box=%s  lower face box=%s" % [str(upper), str(lower)])
	print("energy  lift | lower  upper  frame")
	var fill: SpotLight3D = _dir.get("_fill")
	var base_lower := 0.0
	for c in CANDS:
		var e := float(c[0])
		var lift := float(c[1])
		# Drive the real setters the director uses, so the numbers describe the
		# shipped rule and not a probe-only placement.
		_dir.set("fill_energy_override", e)
		_dir.set("fill_lift_override", lift)
		for i in 45:
			_freeze()
			await process_frame
		var img: Image = await _grab()
		var l := _luma(img, lower)
		var u := _luma(img, upper)
		var f := _luma(img, Rect2i(0, 0, img.get_width(), img.get_height()))
		if base_lower == 0.0:
			base_lower = l
		print("%.2f    %.2f | %.4f %.4f %.4f   lower-vs-dark %+.1f%%" % [
			e, lift, l, u, f, (l / maxf(base_lower, 0.0001) - 1.0) * 100.0])
		img.save_png(ProjectSettings.globalize_path(
			OUT.path_join("e%03d_l%03d.png" % [int(e * 100), int(lift * 100)])))
	_restore()
	quit()


func _restore() -> void:
	if FileAccess.file_exists(BACKUP_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(BACKUP_REL),
			ProjectSettings.globalize_path(SAVE_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(BACKUP_REL))