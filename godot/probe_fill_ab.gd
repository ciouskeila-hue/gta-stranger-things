extends SceneTree
## A/B the cutscene face lamp on the SAME frame, under the same camera, with the
## same subject — the only way to tell whether the lamp helps or merely brightens.
##
## Runs WINDOWED (needs a real viewport to read pixels back), writes one PNG pair
## and prints the mouth-region luminance for each. Nothing else is measured.
##
##   & $g --path <proj> -s probe_fill_ab.gd

const OUT := "res://shots/fillab"
const MISSION_ID := "m02"

var _main: Node3D
var _cam: Camera3D
var _dir: Director
var _player: Player


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	_main = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(_main)
	for i in 30:
		await process_frame
	get_root().size = Vector2i(640, 360)
	_main.call("freeze_quality", 0.45, 2)
	if bool(_main.get("night")):
		_main.call("_toggle_night")
	_cam = _main.get("camera") as Camera3D
	_dir = _main.get("director") as Director
	_player = _main.get("player") as Player

	var story: Story = _main.get("story") as Story
	if story.available().is_empty():
		story.done.clear()
	var mission: Dictionary = {}
	for m in story.missions:
		if String((m as Dictionary).get("id", "")) == MISSION_ID:
			mission = m
			break
	if mission.is_empty():
		print("FAIL no mission")
		return
	_dir.call("run_scene", mission, _player.rig)
	print("after run_scene: active=%s other=%s" % [
		str(_dir.active), str(_dir.other_rig != null)])
	for i in 5:
		await process_frame

	# Walk to the point where the listener is speaking, so the lamp has a face to
	# light and the mouth is actually being driven.
	# Wait for a frame where the mouth is actually IN the picture. Early frames are
	# the establishing wide, where the subject's projection legitimately lands off
	# screen — the first run measured the mouth at x=20650 on a 640 px frame and
	# its "patch" was whatever the clamp landed on.
	# `other_rig` only exists once the director has spawned the scene partner, and
	# on a fresh season m02 may still be locked. Drive the marker first, then wait.
	var measured: Node3D = null
	for i in 900:
		await process_frame
		# Stop as soon as the scene ends, or the loop runs past every line and the
		# listener is freed before the measurement — measured: idx=9 of 9 lines.
		if not _dir.active:
			break
		if _dir.other_rig == null:
			continue
		# Either speaker will do: the lamp follows whoever the shot is about, and the
		# question is whether it lifts the face, not which mouth is moving.
		var talking_any := bool(_dir.talking.get("other", false)) \
			or bool(_dir.talking.get("hero", false))
		if not talking_any:
			continue
		var subject_rig: Node3D = _dir.other_rig
		if bool(_dir.talking.get("hero", false)):
			subject_rig = _player.rig
		var probe: Vector3 = subject_rig.call("head_position")
		var p2: Vector2 = _cam.unproject_position(probe)
		# Bounds in VIEWPORT space, not window space. The project stretches with
		# canvas_items, so a 640x360 window still has a 1600x900 viewport: testing
		# against the window size rejected every head at y=450 and the probe ran to
		# the end of the scene without ever meeting its condition.
		var vr := _cam.get_viewport().get_visible_rect().size
		var m := vr * 0.06
		if p2.x > m.x and p2.x < vr.x - m.x and p2.y > m.y and p2.y < vr.y - m.y:
			measured = subject_rig
			break
	if measured == null:
		print("FAIL no speaker on screen  active=%s lines=%d idx=%d" % [
			str(_dir.active), _dir._lines.size(), _dir._index])
		return

	var subject: Node3D = measured
	var head: Vector3 = subject.call("head_position")
	var sk: Skeleton3D = subject.get("skel") as Skeleton3D
	var ji := int(subject.call("bone_index", "jaw"))
	var mouth: Vector3 = head
	if sk != null and ji >= 0:
		mouth = sk.global_transform * sk.get_bone_global_pose(ji).origin

	# Freeze the CAMERA too, not just the line timer. The lamp is placed relative to
	# the lens every frame, so a lens still easing between shots moves the lamp AND
	# the subject between settings — measured: the mouth landed at (796,368) for one
	# setting and (782,379) for the next, so the "sweep" compared different frames.
	# main.gd is what drives the cutscene camera every frame, so it is the node that
	# has to stop. The director stays live because it also places the lamp.
	# Freeze the SCRIPT advance only. `main._process` must keep running because it is
	# what calls `update_cutscene_camera`, which is where the lamp gets placed — and
	# turning it off made every setting measure the identical 64.1, i.e. a lamp that
	# was never re-placed. Holding `_timer` fixes the shot while leaving the camera
	# and the lamp live.
	_player.set_process(false)
	for pair in [[0.0, "off"], [0.40, "e040"], [0.62, "e062"], [0.85, "e085"], [1.10, "e110"]]:
		var on := float(pair[0]) > 0.001
		_dir.face_fill = on
		_dir.fill_energy_override = float(pair[0])
		# Let the fade settle WITHOUT letting the shot change underneath us.
		# A sweep that ran 40 real frames per setting crossed a cut: two settings
		# measured the same frame, a third measured a different subject entirely,
		# and the mouth coordinates jumped to x=-362 and x=12961. Freeze the
		# director's clock so every setting is the same moment of the same shot.
		# Pin the director's LINE TIMER, not its whole `_process`. Turning `_process`
		# off also stopped `_place_face_fill`, so the lamp never faded in and every
		# setting measured the identical 102.2 — a sweep that proves nothing.
		# `_timer` is the only thing that advances the script; holding it fixed keeps
		# the camera, the clip playback and the lamp all live on the same frame.
		# Median over many frames instead of a single sample at an exactly-frozen
		# instant. The camera keeps easing no matter how the script is pinned, so a
		# single-frame comparison compared different framings — measured: consecutive
		# settings landed the mouth at (796,368) and (784,375). The median over 24
		# frames is stable to about a level and is what a viewer's eye integrates
		# anyway. The mouth is re-projected every frame for the same reason.
		var samples: Array = []
		var last_img: Image = null
		var last_sp := Vector2.ZERO
		for i in 24:
			_dir.set("_timer", 999.0)
			await process_frame
			var im := get_root().get_texture().get_image()
			if im == null:
				continue
			var sp2 := _cam.unproject_position(mouth)
			var vr2 := _cam.get_viewport().get_visible_rect().size
			if sp2.x < 0.0 or sp2.y < 0.0 or sp2.x > vr2.x or sp2.y > vr2.y:
				continue
			samples.append(_patch(im, sp2))
			last_img = im
			last_sp = sp2
		if samples.is_empty():
			print("fill=%s  no in-frame sample" % String(pair[1]))
			continue
		samples.sort()
		var med: float = float(samples[samples.size() / 2])
		if last_img != null:
			last_img.save_png(ProjectSettings.globalize_path(
				OUT.path_join("fill_%s.png" % String(pair[1]))))
		print("fill=%s  mouth at (%.0f,%.0f)  median luminance %.1f over %d frames" % [
			String(pair[1]), last_sp.x, last_sp.y, med, samples.size()])
	_dir.set_process(true)
	print("wrote %s" % ProjectSettings.globalize_path(OUT))


func _patch(img: Image, at: Vector2) -> float:
	var w := img.get_width()
	var h := img.get_height()
	var box := 70
	var x0 := clampi(int(at.x) - box / 2, 0, maxi(0, w - box))
	var y0 := clampi(int(at.y) - box / 2, 0, maxi(0, h - box))
	var sum := 0.0
	var n := 0
	for y in box:
		for x in box:
			var c := img.get_pixel(x0 + x, y0 + y)
			sum += 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
			n += 1
	return 255.0 * sum / maxf(1.0, float(n))