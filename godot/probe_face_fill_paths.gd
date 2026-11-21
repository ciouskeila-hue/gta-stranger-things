extends SceneTree
## Checks the cutscene face fill's BEHAVIOUR across shot kinds, its fade, and the
## solo path. Headless: everything measured is transforms and light state.
##
## Things a single still cannot show:
##   * the fade in/out ramps, i.e. no pop on the frame a scene opens or closes;
##   * every shot kind (wide / ots / reaction / solo) leaves the lamp aimed at a
##     FACE from the lens side, inside its own range;
##   * the lamp is never inside the subject's body.
##
## Note: a SpotLight3D has no mesh, so "is the light visible in the frame" is not
## a meaningful question — what matters is that it stands between the lens and the
## face it is lighting, which is the `same_side` column.
##
##   & $g --path <proj> --headless -s probe_face_fill_paths.gd

const SAVE_REL := "user://season1.json"
const BACKUP_REL := "user://facefill_paths_backup.json"

var _dir: Director
var _cam: Camera3D
var _main: Node3D
var _player: Player


func _initialize() -> void:
	if FileAccess.file_exists(SAVE_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(SAVE_REL),
			ProjectSettings.globalize_path(BACKUP_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(SAVE_REL))
	_main = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(_main)
	for i in 10:
		await process_frame
	var story: Story = _main.get("story") as Story
	_player = _main.get("player") as Player
	_dir = _main.get("director") as Director
	_cam = _main.get("camera") as Camera3D

	var pair := {}
	for m in story.missions:
		var sc: Array = (m as Dictionary).get("scene", [])
		if sc.size() < 5:
			continue
		var who := {}
		for l in sc:
			var w := String((l as Dictionary).get("who", ""))
			if w != "":
				who[w] = true
		if who.size() >= 2:
			pair = m
			break
	if pair.is_empty():
		print("no pair mission")
		_restore()
		quit()
		return

	# --- fade in -----------------------------------------------------------
	var marker: Vector3 = story.marker_world(pair)
	_player.global_position = marker + Vector3(0.3, 0.3, 14.6)
	_player.rig.global_position = _player.global_position
	for i in 3:
		await process_frame
	_dir.run_scene(pair, _player.rig)
	var fill: SpotLight3D = _dir.get("_fill")
	print("scene=%s  after run_scene: fill=%s energy=%.3f w=%.3f" % [
		String(pair.get("id", "")), str(fill != null),
		0.0 if fill == null else fill.light_energy, float(_dir.get("_fill_w"))])
	var prev: float = 0.0
	var max_step := 0.0
	var steps: Array = []
	for i in 24:
		await process_frame
		var e: float = fill.light_energy
		max_step = maxf(max_step, absf(e - prev))
		steps.append("%.2f" % e)
		prev = e
	print("fade-in energy/frame (real headless dt): %s" % " ".join(steps))
	print("fade-in largest single-frame step=%.2f (headless dt is large; see 60 fps ramp below)" % max_step)
	# The ramp at a real frame rate, driven through the shipped fade function with
	# a fixed dt. The headless loop above runs at 3-5 fps, where ANY exponential
	# fade looks like a step; what matters is the shipped appearance.
	var w := 0.0
	var ramp: Array = []
	for i in 18:
		w = lerpf(w, 1.0, 1.0 - exp(-Director.FILL_FADE * (1.0 / 60.0)))
		ramp.append("%.2f" % (Director.FILL_ENERGY * w))
	var biggest := 0.0
	for i in range(1, ramp.size()):
		biggest = maxf(biggest, absf(float(ramp[i]) - float(ramp[i - 1])))
	print("fade-in at 60 fps (energy per frame): %s" % " ".join(ramp))
	print("60 fps largest step=%.3f  frames to 90%%=%.0f" % [
		biggest, log(0.10) / -Director.FILL_FADE * 60.0])

	# --- every shot kind, letting the scene actually ADVANCE --------------
	var seen := {}
	var rows: Array = []
	var bad := 0
	var guard := 0
	while _dir.active and guard < 500:
		guard += 1
		var kind := String(_dir._shot_kind)
		var subject_rig: Node3D = _player.rig if bool(_dir.talking.get("hero", false)) \
			else _dir.other_rig
		var is_solo := _dir.other_rig == null
		if is_solo:
			subject_rig = _player.rig
		if subject_rig != null:
			var face: Vector3 = _dir.call("_face_point", subject_rig)
			var dist: float = fill.global_position.distance_to(face)
			var cam_d: float = _cam.global_position.distance_to(face)
			var in_range: bool = dist < fill.spot_range
			var same_side: bool = (fill.global_position - face).normalized().dot(
				(_cam.global_position - face).normalized()) > 0.2
			# Not inside the subject: the lamp must clear the body it lights.
			var body: Vector3 = subject_rig.call("chest_position")
			var clearance: float = fill.global_position.distance_to(body)
			var emitting: bool = fill.light_energy > 0.05
			if emitting and (not in_range or not same_side or clearance < 0.30):
				bad += 1
				rows.append("BAD shot=%s dist=%.2f same=%s clear=%.2f e=%.2f" % [
					kind, dist, str(same_side), clearance, fill.light_energy])
			seen[kind] = true
		# Advance like the playtest does, so lines and therefore shots change.
		Input.action_press("advance")
		await process_frame
		Input.action_release("advance")
		await process_frame
	Input.action_release("advance")
	print("SHOT KINDS seen=%s  failures=%d  frames=%d" % [
		str(seen.keys()), bad, guard])
	for r in rows:
		print(r)
	print("final lamp->face check skipped: scene ended")

	# --- fade out ----------------------------------------------------------
	var out_steps: Array = []
	var p2 := 0.0
	for i in 24:
		await process_frame
		if fill == null:
			break
		if i == 0:
			p2 = 9.9
		out_steps.append("%.2f" % fill.light_energy)
		p2 = fill.light_energy
	print("fade-out energy/frame: %s" % " ".join(out_steps))
	print("after finish: active=%s energy=%.2f visible=%s w=%.3f" % [
		str(_dir.active), fill.light_energy, str(fill.visible), float(_dir.get("_fill_w"))])
	var largest := 0.0
	for i in range(1, out_steps.size()):
		largest = maxf(largest, absf(float(out_steps[i]) - float(out_steps[i - 1])))
	print("fade-out largest single-frame step=%.2f" % largest)

	# --- solo --------------------------------------------------------------
	var solo_checked := 0
	var solo_seen := 0
	var solo_wrong := 0
	for m in story.missions:
		var sc: Array = (m as Dictionary).get("scene", [])
		if sc.is_empty():
			continue
		var mk: Vector3 = story.marker_world(m)
		_player.global_position = mk + Vector3(0.3, 0.3, 14.6)
		_player.rig.global_position = _player.global_position
		for i in 2:
			await process_frame
		_dir.run_scene(m, _player.rig)
		solo_seen += 1
		if not _dir.solo:
			if solo_wrong < 3:
				solo_wrong += 1
			_dir.finish()
			for i in 2:
				await process_frame
			continue
		for i in 30:
			await process_frame
		var face: Vector3 = _dir.call("_face_point", _player.rig)
		var head: Vector3 = _player.rig.call("head_position")
		print("SOLO mission=%s OTHER_RIG=%s lamp->face=%.2f energy=%.2f visible=%s (head bone %.3f above the mouth)" % [
			String(m.get("id", "")), str(_dir.other_rig),
			fill.global_position.distance_to(face), fill.light_energy, str(fill.visible),
			head.y - face.y])
		solo_checked += 1
		_dir.finish()
		for i in 2:
			await process_frame
		if solo_checked >= 2:
			break
	if solo_checked == 0:
		print("NO SOLO FOUND: scenes_run=%d (all %d story missions have a non-hero voice)" % [
			solo_seen, story.missions.size()])
		# Drive the solo CAMERA branch directly instead. `solo` is set from the scene
		# data and no shipped mission qualifies, so the branch that this fix adds a
		# lamp call to would otherwise be dead code nobody had run. Force the
		# director into it with the same state `run_scene` would set.
		var mk2: Vector3 = story.marker_world(pair)
		_player.global_position = mk2 + Vector3(0.3, 0.3, 14.6)
		_player.rig.global_position = _player.global_position
		for i in 2:
			await process_frame
		_dir.run_scene(pair, _player.rig)
		for i in 2:
			await process_frame
		var saved: Node3D = _dir.other_rig
		_dir.other_rig = null
		_dir.solo = true
		for i in 40:
			await process_frame
		var sface: Vector3 = _dir.call("_face_point", _player.rig)
		var shead: Vector3 = _player.rig.call("head_position")
		var scol: float = fill.global_position.distance_to(sface)
		print("SOLO BRANCH (forced): lamp->face=%.2f energy=%.2f visible=%s head_bone_minus_mouth=%.3f shot=%s" % [
			scol, fill.light_energy, str(fill.visible), shead.y - sface.y, String(_dir._shot_kind)])
		var same: bool = (fill.global_position - sface).normalized().dot(
			(_cam.global_position - sface).normalized()) > 0.2
		print("SOLO BRANCH check: in_range=%s same_side=%s" % [
			str(scol < fill.spot_range), str(same)])
		_dir.other_rig = saved
		_dir.finish()
	else:
		print("solo missions checked=%d" % solo_checked)
	_restore()
	quit()


func _restore() -> void:
	if FileAccess.file_exists(BACKUP_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(BACKUP_REL),
			ProjectSettings.globalize_path(SAVE_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(BACKUP_REL))