extends SceneTree
## Is the face lamp still doing its job after the axis fix moved the lens to the
## other side of the pair? Same frame, lamp on vs off, mouth patch measured both
## times. If the lake of light the new camera sits in has simply made the whole
## shot darker, the lamp should still add a clear delta; if the lamp is not
## reaching the face any more, the delta collapses.
##
##   & $g --path <proj> -s probe_fill_axis.gd

const OUT := "res://shots/fillacap"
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
	var mission: Dictionary = {}
	for m in story.missions:
		if String((m as Dictionary).get("id", "")) == MISSION_ID:
			mission = m
			break
	_dir.call("run_scene", mission, _player.rig)

	# Wait for the HERO speaking in an over-the-shoulder, with the mouth in frame.
	# The jaw hinge has to outlive the loop that finds it, so it is declared here.
	var found := false
	var jw := Vector3.ZERO
	for i in 900:
		await process_frame
		if not _dir.active:
			break
		if _dir.other_rig == null:
			continue
		if String(_dir._shot_kind) != "ots" or not bool(_dir.talking.get("hero", false)):
			continue
		var rig := _player.rig
		var sk: Skeleton3D = rig.get("skel") as Skeleton3D
		var ji := int(rig.call("bone_index", "jaw"))
		if sk == null or ji < 0:
			continue
		var j := sk.global_transform * sk.get_bone_global_pose(ji).origin
		if _cam.is_position_behind(j):
			continue
		var p: Vector2 = _cam.unproject_position(j)
		var vr := _cam.get_viewport().get_visible_rect().size
		var m := vr * 0.10
		if p.x > m.x and p.x < vr.x - m.x and p.y > m.y and p.y < vr.y - m.y:
			jw = j
			found = true
			break
	if not found:
		print("FAIL no hero ots with mouth in frame")
		return
	var vl := float(_dir.get("_fill_w"))
	print("at a frozen hero ots: lamp weight=%.2f energy=%.2f" % [
		vl, float(_dir.get("fill_energy_override"))])
	# Is the lamp actually a live node in the tree, with power, aimed at the
	# point being measured? A lamp that is placed but not in the tree, or whose
	# cone does not cover the focus, changes nothing and every A/B comes back
	# identical — which is exactly what the first run measured.
	await process_frame
	var lamp: SpotLight3D = _dir.get("_fill") as SpotLight3D
	if lamp == null:
		print("DIAG lamp is null")
	else:
		print("DIAG lamp in_tree=%s visible=%s energy=%.3f pos=%s" % [
			str(lamp.is_inside_tree()), str(lamp.visible), lamp.light_energy,
			str(lamp.global_position)])
		var face_pt: Vector3 = _dir.call("_face_point", _player.rig)
		print("DIAG face point=%s  lamp->face=%.2f m  range=%.1f angle=%.1f" % [
			str(face_pt), lamp.global_position.distance_to(face_pt),
			lamp.spot_range, lamp.spot_angle])
		# Where the measured point lands on screen, and how big the head is there.
		# A patch median of 165 with the recorded capture at 72 means the probe is
		# sampling something other than this face; the screen position says what.
		var sp_diag: Vector2 = _cam.unproject_position(jw)
		print("DIAG jaw hinge on screen=(%.0f,%.0f)  viewport=%s  cam->face=%.2f m" % [
			sp_diag.x, sp_diag.y, str(_cam.get_viewport().get_visible_rect().size),
			_cam.global_position.distance_to(face_pt)])
		var w3b: World3D = (_main.get("world") as Node3D).get_world_3d()
		print("DIAG lights in tree: %d" % _count_lights(_main))
		var aim: Vector3 = -lamp.global_transform.basis.z
		var to_face: Vector3 = (face_pt - lamp.global_position).normalized()
		print("DIAG aim dot face = %.3f (1.0 = dead on, < cos(35deg)=0.82 = outside cone)" % [
			aim.dot(to_face)])
		var ex: float = float(_dir.call("_exposure_scale"))
		var w: Node = _main.get("world")
		var tm := -1.0
		if w != null:
			var w3: World3D = (w as Node3D).get_world_3d()
			if w3 != null and w3.environment != null:
				tm = w3.environment.tonemap_exposure
		print("DIAG exposure scale=%.3f  tonemap=%.2f" % [ex, tm])

	var results := {}
	# Run "on" FIRST. Turning the lamp off drives `_fill_w` to 0, and the fade is
	# exponential at FILL_FADE=2.6/s, so 30 frames (~1.4 s at 14 fps) is only
	# about 1 - exp(-2.6*1.4) = 97% — close enough by the end of a run, but the
	# first frames after re-enabling would still be ramping and would bias the
	# "on" median downward. Going on -> off removes that; the off sample only has
	# to be fully dark, which it is by frame 30.
	# Descending, so every setting fades DOWN from a lit state and no sample is
	# taken while the lamp is still ramping up.
	for setting in [[1.10, "e110"], [2.0, "e200"], [3.0, "e300"], [4.5, "e450"], [0.0, "off"]]:
		_dir.face_fill = float(setting[0]) > 0.001
		_dir.fill_energy_override = float(setting[0])
		# 45 frames: the fade is exp(-2.6*dt) and a frame is ~70 ms here, so 45
		# frames is ~3.2 s and settles to within 0.03% of the target.
		var samples: Array = []
		for i in 45:
			_dir.set("_timer", 999.0)
			await process_frame
			var im := get_root().get_texture().get_image()
			if im == null:
				continue
			var sp := _cam.unproject_position(jw)
			var vr2 := _cam.get_viewport().get_visible_rect().size
			if sp.x < 0 or sp.y < 0 or sp.x > vr2.x or sp.y > vr2.y:
				continue
			# Take the median over the last 15 frames only, so the ramp cannot
			# enter the sample at all.
			if i >= 30:
				samples.append(_patch(im, sp, 24))
			if i == 44:
				im.save_png(ProjectSettings.globalize_path(OUT.path_join("fill_%s.png" % String(setting[1]))))
		if samples.is_empty():
			print("%s: no sample" % String(setting[1]))
			continue
		samples.sort()
		results[String(setting[1])] = float(samples[samples.size() / 2])
		print("%-5s mouth patch median %.1f  over %d frames" % [
			String(setting[1]), results[String(setting[1])], samples.size()])
	if results.has("off"):
		var base: float = results["off"]
		var parts: Array = []
		for k in results:
			if k == "off":
				continue
			parts.append("%s +%.1f (%.0f%%)" % [k, float(results[k]) - base,
				100.0 * (float(results[k]) - base) / maxf(1.0, base)])
		print("VERDICT vs unlit %.1f: %s" % [base, "  ".join(parts)])


## How many lights the renderer can actually see. A lamp parented to the camera
## that was created before the camera entered the tree still counts as "in tree"
## but can end up in a world the renderer is not drawing.
func _count_lights(n: Node) -> int:
	var c := 0
	if n is Light3D:
		c += 1
	for ch in n.get_children():
		c += _count_lights(ch)
	return c


## Sample in IMAGE pixels. `unproject_position` returns VIEWPORT coordinates, and
## this project stretches with `canvas_items`, so a 640x360 readback of a 1600x900
## viewport needs the scale applied — the same conversion every other tool does.
## Skipping it sampled the clamped corner instead: the jaw hinge at viewport
## (799,450) is off the right edge of a 640-wide image, and the "mouth patch" was
## 165/255 of whatever ground the clamp landed on. That is why on and off both
## read 165.7: neither was measuring a face.
func _patch(img: Image, at: Vector2, box: int) -> float:
	var w := img.get_width()
	var h := img.get_height()
	var vr := _cam.get_viewport().get_visible_rect().size
	var sx := float(w) / maxf(1.0, vr.x)
	var sy := float(h) / maxf(1.0, vr.y)
	var x0 := clampi(int(at.x * sx) - box / 2, 0, maxi(0, w - box))
	var y0 := clampi(int(at.y * sy) - box / 2, 0, maxi(0, h - box))
	var sum := 0.0
	var n := 0
	for y in box:
		for x in box:
			var c := img.get_pixel(x0 + x, y0 + y)
			sum += 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
			n += 1
	return 255.0 * sum / maxf(1.0, float(n))