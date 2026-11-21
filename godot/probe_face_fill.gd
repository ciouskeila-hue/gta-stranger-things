extends SceneTree
## Does the cutscene face fill actually light a FACE, and by how much?
##
## Runs WINDOWED (needs a real viewport) but writes to its own output folder, so
## it does not touch the recording probe's directory.
##
## Measures the mean luminance of a head-sized crop around the speaker's mouth in
## a real frame, with the lamp on and off, plus the whole-frame average so "the
## face got brighter" can be separated from "the whole picture changed".
##
##   & $g --path <proj> -s probe_face_fill.gd

const OUT := "res://shots/facefill"
const SAVE_REL := "user://season1.json"
const BACKUP_REL := "user://facefill_backup.json"

var _dir: Director
var _main: Node3D


func _luma(img: Image, r: Rect2i) -> float:
	var acc := 0.0
	var n := 0
	for y in range(maxi(0, r.position.y), mini(img.get_height(), r.position.y + r.size.y)):
		for x in range(maxi(0, r.position.x), mini(img.get_width(), r.position.x + r.size.x)):
			var c := img.get_pixel(x, y)
			acc += c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
			n += 1
	if n == 0:
		return -1.0
	return acc / float(n)


func _grab() -> Image:
	for i in 3:
		await RenderingServer.frame_post_draw
	var img: Image = get_root().get_texture().get_image()
	if img.get_format() != Image.FORMAT_RGBA8 and img.get_format() != Image.FORMAT_RGB8:
		img.convert(Image.FORMAT_RGBA8)
	return img


## Freeze the scene on its current line. Without this the director advances the
## dialogue while the probe waits 90 frames for the lamp to settle, and the two
## frames being compared are two different shots.
func _freeze(dir: Director) -> void:
	dir.set("_timer", 1.0e6)
	dir.set("_line_time", 1.0e7)


func _box_for(cam: Camera3D, face: Vector3, h: float, img: Image) -> Rect2i:
	# `unproject_position` answers in the VIEWPORT's coordinates, which under the
	# project's `canvas_items` stretch are the 1600x900 design size even when the
	# window (and therefore the grabbed image) is smaller. Scale the projected
	# geometry into image pixels or the box lands outside the picture.
	var vp: Vector2 = cam.get_viewport().get_visible_rect().size
	var s := Vector2(float(img.get_width()) / maxf(vp.x, 1.0),
		float(img.get_height()) / maxf(vp.y, 1.0))
	var scr: Vector2 = cam.unproject_position(face) * s
	var a: Vector2 = cam.unproject_position(face + Vector3(0, h * 0.05, 0)) * s
	var b: Vector2 = cam.unproject_position(face - Vector3(0, h * 0.05, 0)) * s
	var half := int(clampf(absf(a.y - b.y) * 1.1, 8.0, 200.0))
	var x0 := clampi(int(scr.x) - half, 0, maxi(0, img.get_width() - 2 * half - 1))
	var y0 := clampi(int(scr.y) - half, 0, maxi(0, img.get_height() - 2 * half - 1))
	return Rect2i(x0, y0, half * 2, half * 2)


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
	# Small window: this box has 8 GB and another capture is running alongside, and
	# a 1600x900 windowed run was getting OOM-killed during world load. The face
	# crop is measured from the projected rig geometry, so its box shrinks with the
	# frame and the comparison stays valid.
	get_root().size = Vector2i(640, 360)
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
	Engine.max_fps = 0
	for i in 30:
		await process_frame

	var story: Story = _main.get("story") as Story
	var player: Player = _main.get("player") as Player
	var dir: Director = _main.get("director") as Director
	_dir = dir
	var cam: Camera3D = _main.get("camera") as Camera3D
	var hud := _main.get("hud") as CanvasLayer
	if hud:
		hud.visible = false
	# Pin the render scale: the quality ladder changes resolution mid-run and a
	# comparison between two differently-sized frames is meaningless.
	_main.call("freeze_quality", 1.0, 0)

	# Straight out of the whole mission table, not `available()`: the probe must not
	# depend on how far the player's save has unlocked. First mission with two
	# voices and at least four lines.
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
	if mission.is_empty():
		print("no two-voice mission in story.json")
		_restore()
		quit()
		return
	print("mission=%s lines=%d" % [String(mission.get("id", "")),
		(mission.get("scene", []) as Array).size()])
	var marker: Vector3 = story.marker_world(mission)
	player.global_position = marker + Vector3(0.3, 0.3, 14.6)
	player.rig.global_position = player.global_position
	for i in 3:
		await process_frame
	dir.run_scene(mission, player.rig)
	for i in 20:
		await process_frame

	if dir.other_rig == null:
		print("no listener spawned")
		_restore()
		quit()
		return

	# Advance to a line the HERO speaks, so the subject is the player's rig.
	var guard := 0
	while guard < 600 and not bool(dir.talking.get("hero", false)):
		Input.action_press("advance")
		await process_frame
		Input.action_release("advance")
		await process_frame
		guard += 1
	_freeze(dir)
	for i in 30:
		_freeze(dir)
		await process_frame
	print("shot_kind=%s hero_talking=%s line=%d" % [
		String(dir._shot_kind), str(dir.talking.get("hero", false)), int(dir._index)])

	var subj: Node3D = player.rig
	var face: Vector3 = dir.call("_face_point", subj)
	var head: Vector3 = subj.call("head_position")
	var h := float(subj.get("height"))
	print("face y=%.3f head_bone y=%.3f (mouth is %.3f BELOW the head bone)" % [
		face.y, head.y, head.y - face.y])
	print("cam dist to face=%.2f to head bone=%.2f fov=%.1f" % [
		cam.global_position.distance_to(face), cam.global_position.distance_to(head), cam.fov])

	var fill: SpotLight3D = dir.get("_fill")

	# --- OFF ---------------------------------------------------------------
	dir.set("face_fill", false)
	for i in 100:
		_freeze(dir)
		await process_frame
	var img_off: Image = await _grab()
	var box: Rect2i = _box_for(cam, face, h, img_off)
	print("image=%dx%d format=%d  crop=%s  face_ndc=(%.0f,%.0f)" % [
		img_off.get_width(), img_off.get_height(), img_off.get_format(), str(box),
		cam.unproject_position(face).x, cam.unproject_position(face).y])
	img_off.save_png(ProjectSettings.globalize_path(OUT.path_join("face_off.png")))
	print("[OFF] fill energy=%.3f visible=%s" % [
		0.0 if fill == null else fill.light_energy, str(false if fill == null else fill.visible)])

	# --- ON ----------------------------------------------------------------
	dir.set("face_fill", true)
	for i in 100:
		_freeze(dir)
		await process_frame
	var img_on: Image = await _grab()
	img_on.save_png(ProjectSettings.globalize_path(OUT.path_join("face_on.png")))
	print("[ON] fill energy=%.3f visible=%s" % [
		0.0 if fill == null else fill.light_energy, str(false if fill == null else fill.visible)])

	var l_off := _luma(img_off, box)
	var l_on := _luma(img_on, box)
	var full := Rect2i(0, 0, img_on.get_width(), img_on.get_height())
	var f_off := _luma(img_off, full)
	var f_on := _luma(img_on, full)
	print("FACE crop luma off=%.4f on=%.4f delta=%+.4f ratio=%.2fx" % [
		l_off, l_on, l_on - l_off, l_on / maxf(l_off, 0.0001)])
	print("FRAME luma off=%.4f on=%.4f delta=%+.4f" % [f_off, f_on, f_on - f_off])
	# The GROUND beside the subject: a fill that pools light on the street is a
	# lamp in the picture, whatever its energy. Measured separately from the face.
	var g_box := Rect2i(box.position.x - box.size.x * 2, box.position.y + int(box.size.y * 1.3),
		box.size.x, maxi(8, img_on.get_height() - (box.position.y + int(box.size.y * 1.3)) - 2))
	var g_off := _luma(img_off, g_box)
	var g_on := _luma(img_on, g_box)
	print("GROUND box=%s luma off=%.4f on=%.4f delta=%+.4f" % [
		str(g_box), g_off, g_on, g_on - g_off])
	# Which lamp made it? Switch off the rig's own chest fill (the pre-existing one
	# the director steers) and re-measure the same boxes.
	# Zero its ENERGY, not its visibility: the director's per-frame placement sets
	# `visible` back to true, but never writes energy.
	var rig_fill: OmniLight3D = (subj as Rig).fill_light
	if rig_fill != null:
		var chest_before := rig_fill.light_energy
		rig_fill.light_energy = 0.0
		for i in 30:
			_freeze(dir)
			await process_frame
		var img_no_chest: Image = await _grab()
		print("FACE+spot with rig chest lamp at 0: face=%.4f ground=%.4f (was face=%.4f ground=%.4f)" % [
			_luma(img_no_chest, box), _luma(img_no_chest, g_box), l_on, g_on])
		rig_fill.light_energy = chest_before

	# --- NIGHT -------------------------------------------------------------
	# The lamp's energy is absolute, so the same 1.1 at 1.1 m that reads as bounce
	# in daylight can read as a flashlight on a moonlit street. Measure it.
	_main.call("_toggle_night")
	dir.set("face_fill", false)
	for i in 60:
		_freeze(dir)
		await process_frame
	var n_off: Image = await _grab()
	var nl_off := _luma(n_off, box)
	var nf_off := _luma(n_off, full)
	dir.set("face_fill", true)
	for i in 90:
		_freeze(dir)
		await process_frame
	var n_on: Image = await _grab()
	var nl_on := _luma(n_on, box)
	var nf_on := _luma(n_on, full)
	n_off.save_png(ProjectSettings.globalize_path(OUT.path_join("night_off.png")))
	n_on.save_png(ProjectSettings.globalize_path(OUT.path_join("night_on.png")))
	print("NIGHT face off=%.4f on=%.4f delta=%+.4f ratio=%.2fx | frame off=%.4f on=%.4f" % [
		nl_off, nl_on, nl_on - nl_off, nl_on / maxf(nl_off, 0.0001), nf_off, nf_on])
	_main.call("_toggle_night")

	if fill != null:
		var pos: Vector3 = fill.global_position
		print("lamp pos=%s dist_to_face=%.2f dist_to_cam=%.2f energy=%.3f range=%.1f angle=%.1f" % [
			str(pos), pos.distance_to(face), pos.distance_to(cam.global_position),
			fill.light_energy, fill.spot_range, fill.spot_angle])
		var ray := PhysicsRayQueryParameters3D.create(cam.global_position, face, 0b0001)
		var hit := _main.get_world_3d().direct_space_state.intersect_ray(ray)
		print("LOS lens->face blocked=%s" % str(not hit.is_empty()))
		var ray2 := PhysicsRayQueryParameters3D.create(pos, face, 0b0001)
		var hit2 := _main.get_world_3d().direct_space_state.intersect_ray(ray2)
		print("LOS lamp->face blocked=%s (%s)" % [
			str(not hit2.is_empty()),
			"nothing" if hit2.is_empty() else String((hit2.get("collider") as Node).name)])
	_restore()
	quit()


func _restore() -> void:
	if FileAccess.file_exists(BACKUP_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(BACKUP_REL),
			ProjectSettings.globalize_path(SAVE_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(BACKUP_REL))
