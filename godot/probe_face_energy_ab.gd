extends SceneTree
## One frame, several energies, TWO subjects: settles the shipped value.
##
## The face lamp's energy was picked on MIKE (1.45 m, dark jacket). A concurrent
## capture measurement argued a white-clothed subject blows out at that energy,
## but it could not say whether the lower energy still lifts a DARK subject out
## of the backlit silhouette. This measures both in the same frame:
##
##   * the LOWER face (mouth + chin), which is the part that has to be legible;
##   * the UPPER face, to catch a setting that only lights the forehead;
##   * the whole frame, to catch a setting that lights the street.
##
## The white-clothed subject is the `eleven` rig, which is what the director
## spawns for 乔伊斯 / 南希 (director.gd `_spawn_listener`), so it is the real
## rig those lines are covered on, not a stand-in.
##
## Windowed (needs a real frame). Own output folder.
##
##   & $g --path <proj> -s probe_face_energy_ab.gd

const OUT := "res://shots/facefill_energy"
const SAVE_REL := "user://season1.json"
const BACKUP_REL := "user://facefill_energy_backup.json"

## energy values to compare on the SAME frozen frame
const ENERGIES := [0.0, 0.40, 0.62, 0.80, 0.95, 1.10]

var _main: Node3D
var _dir: Director
var _extra: Rig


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


## Crops in IMAGE pixels: unproject_position answers in the 1600x900 DESIGN
## space under `canvas_items` stretch, which is not the grabbed image size.
func _boxes(cam: Camera3D, subj: Node3D, img: Image) -> Array:
	var vp: Vector2 = cam.get_viewport().get_visible_rect().size
	var s := Vector2(float(img.get_width()) / maxf(vp.x, 1.0),
		float(img.get_height()) / maxf(vp.y, 1.0))
	var face: Vector3 = _dir.call("_face_point", subj)
	var head: Vector3 = subj.call("head_position")
	var h := float(subj.get("height"))
	var mouth: Vector2 = cam.unproject_position(face) * s
	var crown: Vector2 = cam.unproject_position(head + Vector3(0, h * 0.02, 0)) * s
	var chin: Vector2 = cam.unproject_position(face - Vector3(0, h * 0.05, 0)) * s
	var px_per_m := 0.0
	if absf(mouth.y - chin.y) > 0.5:
		px_per_m = absf(mouth.y - chin.y) / maxf(h * 0.05, 0.001)
	var half_w := int(clampf(px_per_m * h * 0.055, 8.0, 160.0))
	var top := int(minf(crown.y, mouth.y))
	var bot := int(maxf(mouth.y, chin.y))
	var mid := (top + bot) / 2
	var cx := int((mouth.x + crown.x) * 0.5)
	var upper := Rect2i(cx - half_w, top, half_w * 2, maxi(2, mid - top))
	var lower := Rect2i(cx - half_w, mid, half_w * 2, maxi(2, bot - mid))
	var full := Rect2i(0, 0, img.get_width(), img.get_height())
	return [upper, lower, full]


func _measure(label: String, subj: Node3D) -> void:
	var face: Vector3 = _dir.call("_face_point", subj)
	var h := float(subj.get("height"))
	print("--- %s rig=%s height=%.2f mouth_y_world=%.3f ---" % [
		label, String(subj.get("rig_id")), h, face.y])
	print("energy | lower    upper    frame    lower-px-per-m")
	var base := 0.0
	for e in ENERGIES:
		_dir.set("fill_energy_override", e)
		for i in 50:
			_freeze()
			await process_frame
		var img: Image = await _grab()
		var bx: Array = _boxes(_main.get("camera") as Camera3D, subj, img)
		var lower: Rect2i = bx[1]
		var l := _luma(img, lower)
		var u := _luma(img, bx[0])
		var f := _luma(img, bx[2])
		if base == 0.0:
			base = l
			print("boxes: upper=%s lower=%s" % [str(bx[0]), str(lower)])
		print("%.2f   | %.4f   %.4f   %.4f   lower-vs-dark %+.0f%%  [%d/255]" % [
			float(e), l, u, f, (l / maxf(base, 0.0001) - 1.0) * 100.0, int(l * 255.0)])
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(
			"%s_e%03d.png" % [String(subj.get("rig_id")), int(float(e) * 100)])))
	_dir.set("fill_energy_override", -1.0)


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
	for i in 20:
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
	print("mission=%s image=%s" % [String(mission.get("id", "")), str(
		get_root().get_texture().get_image().get_size())])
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
	print("shot_kind=%s hero_talking=%s" % [
		String(_dir._shot_kind), str(_dir.talking.get("hero", false))])

	# Pass 1: the dark-clothed child. The hero rig the shot is currently on.
	await _measure("DARK SUBJECT (hero rig as shipped)", player.rig)

	# Pass 2: the white-clothed subject. Build the same rig the director uses for
	# 乔伊斯 and make IT the shot's hero, so the lamp is aimed at its face with the
	# same placement rule and only the material under the light differs.
	_extra = Rig.new()
	world_add(_extra)
	_extra.build("eleven")
	_extra.global_position = marker + Vector3(0.3, 0.3, 14.0)
	_dir.finish()
	for i in 3:
		await process_frame
	_dir.run_scene(mission, _extra)
	for i in 20:
		await process_frame
	guard = 0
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
	print("shot_kind(second)=%s hero_talking=%s" % [
		String(_dir._shot_kind), str(_dir.talking.get("hero", false))])
	await _measure("BRIGHT SUBJECT (eleven rig, Joyce/Nancy)", _extra)
	_restore()
	quit()


func world_add(n: Node) -> void:
	_main.get("world").add_child(n)


func _restore() -> void:
	if FileAccess.file_exists(BACKUP_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(BACKUP_REL),
			ProjectSettings.globalize_path(SAVE_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(BACKUP_REL))
