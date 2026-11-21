extends SceneTree
## Is the shot/reverse-shot cutting across the 180-degree line?
##
## The test is not geometric, it is what the viewer reads: in a correct pair the
## two people must look at EACH OTHER, which means in shot A the listener appears
## on one side of frame and in shot B the hero appears on the OTHER side. If both
## shots put the person who is not speaking on the same side, the pair reads as
## two people side by side talking to the wall.
##
## So measure, per over-the-shoulder frame, the horizontal screen position of the
## person who is NOT speaking, and the direction the speaker faces, both projected
## into camera space. Sign agreement across a speaker swap is the defect.
##
##   & $g --path <proj> -s probe_axis.gd

const MISSION_ID := "m02"

var _main: Node3D
var _cam: Camera3D
var _dir: Director
var _player: Player


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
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
	if mission.is_empty():
		print("FAIL no mission")
		return
	_dir.call("run_scene", mission, _player.rig)

	# Accumulate per speaker: the screen-x of the listener, and the screen-x of
	# the speaker's own gaze direction. Both are horizontal camera-space values,
	# so a positive number means "to the right of the view axis".
	var acc := {"hero": [], "other": []}
	var gaze := {"hero": [], "other": []}
	for i in 900:
		await process_frame
		if not _dir.active:
			break
		if _dir.other_rig == null or String(_dir._shot_kind) != "ots":
			continue
		var hero_speaking := bool(_dir.talking.get("hero", false))
		var other_speaking := bool(_dir.talking.get("other", false))
		if not hero_speaking and not other_speaking:
			continue
		var speaker: Node3D = _player.rig if hero_speaking else _dir.other_rig
		var listener: Node3D = _dir.other_rig if hero_speaking else _player.rig
		var right: Vector3 = _cam.global_transform.basis.x.normalized()
		var sp: Vector3 = speaker.call("head_position")
		var lp: Vector3 = listener.call("head_position")
		# Listener's screen side, relative to the speaker (the frame's centre).
		var lateral := (lp - sp).dot(right)
		# Where the speaker's own face points, also in screen-x terms. A correct
		# reverse shot must put the speaker looking toward the listener's side.
		var facing: Vector3 = speaker.global_transform.basis.z
		facing.y = 0.0
		if facing.length() < 0.01:
			continue
		var look_lateral := facing.normalized().dot(right)
		var key := "hero" if hero_speaking else "other"
		acc[key].append(lateral)
		gaze[key].append(look_lateral)
		if i == 0:
			print("first ots frame: shot=%s hero=%s other=%s" % [
				_dir._shot_kind, str(hero_speaking), str(other_speaking)])

	for k in ["hero", "other"]:
		var a: Array = acc[k]
		var g: Array = gaze[k]
		if a.is_empty():
			print("%-5s no ots frames" % k)
			continue
		var mean := func(xs: Array) -> float:
			var s := 0.0
			for v in xs:
				s += float(v)
			return s / maxf(1.0, float(xs.size()))
		print("%-5s n=%3d  listener screen-x mean %+.3f   speaker gaze screen-x mean %+.3f" % [
			k, a.size(), mean.call(a), mean.call(g)])
	var h: Array = acc["hero"]
	var o: Array = acc["other"]
	if not h.is_empty() and not o.is_empty():
		var sign_h := signf((h[h.size() / 2] as float))
		var sign_o := signf((o[o.size() / 2] as float))
		print("VERDICT listener side: hero-shot %+.0f vs other-shot %+.0f  -> %s" % [
			sign_h, sign_o,
			"OK (opposite sides, they face each other)" if sign_h != sign_o else "BROKEN (same side: axis crossed)"])
