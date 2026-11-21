extends SceneTree
## Automated playtest regression for the Hawkins season-one build.
##
## Drives the real res://scenes/main.tscn in headless mode: walks every
## mission in story order, checks the mission bookkeeping and marker hand-off
## after each one, then exercises hero swap, the car, night and the map.
##
## The script is read-only with respect to the project. The only file it touches
## is the player save (user://season1.json), which is backed up before the run
## and restored afterwards, including on the failure path.
##
## Run:
##   & Godot ... --path C:/Users/pc/gta-web/godot --script res://scripts/playtest.gd --headless --quit-after 20000

const SAVE_REL := "user://season1.json"
const BACKUP_REL := "user://playtest_backup.json"
## Counted from the loaded story, not hard-coded: the season grew from 42 to 55
## errands, and a stale constant made the walk stop early and report the season
## unfinished even though every mission it visited had completed.
var MISSION_COUNT := 42
## How far from a marker this probe stands to disarm it. main.REACH is 14 m; 18
## leaves margin, and the direction is chosen to clear every OTHER marker by at
## least the same amount (see _retreat_point).
const DISARM_DIST := 18.0

var _checks: Array = []
var _main: Node3D
var _save_existed := false
var _bak_existed := false
var _bak_original := PackedByteArray()
var _backup_ok := true
var _restored := false
var _restore_detail := "not run"


func _initialize() -> void:
	var save_path: String = ProjectSettings.globalize_path(SAVE_REL)
	var backup_path: String = ProjectSettings.globalize_path(BACKUP_REL)
	_save_existed = FileAccess.file_exists(save_path)
	# story.save_progress() now keeps the previous generation as season1.json.bak
	# (atomic write). Snapshot that too, or a run leaves the harness's own
	# progress sitting next to the player's save as the "backup" generation.
	_bak_existed = FileAccess.file_exists(save_path + ".bak")
	if _bak_existed:
		_bak_original = _read_file(save_path + ".bak")
	# The writer renames main -> .bak before moving the new generation in, so a
	# save can legitimately be .bak-with-no-main (a kill between the two renames).
	# story.load_progress recovers from exactly that state, so the harness must
	# treat it as "the player has progress", not as "no save to protect" — the
	# old logic took the no-save branch and DELETE the only surviving copy.
	if _bak_existed and not _save_existed:
		_backup_ok = _write_file(backup_path, _bak_original)
		print("[playtest] save main absent but %d-byte backup present; protecting it" \
			% _bak_original.size())
	elif _save_existed:
		var original: PackedByteArray = _read_file(save_path)
		_backup_ok = _write_file(backup_path, original)
		print("[playtest] backed up player save (%d bytes)" % original.size())
	else:
		print("[playtest] no pre-existing player save")
	# Safety net: if a runtime error breaks the coroutine, this still restores.
	get_root().tree_exiting.connect(_on_root_exiting)
	await _run()
	_finish()


# ---------------------------------------------------------------------------
#  Save backup / restore
# ---------------------------------------------------------------------------

func _read_file(path: String) -> PackedByteArray:
	var f: FileAccess = FileAccess.open(path, FileAccess.READ)
	if f == null:
		return PackedByteArray()
	var n: int = f.get_length()
	return f.get_buffer(n)


func _write_file(path: String, data: PackedByteArray) -> bool:
	var f: FileAccess = FileAccess.open(path, FileAccess.WRITE)
	if f == null:
		return false
	f.store_buffer(data)
	return true


func _restore_save() -> void:
	if _restored:
		return
	_restored = true
	var save_path: String = ProjectSettings.globalize_path(SAVE_REL)
	var backup_path: String = ProjectSettings.globalize_path(BACKUP_REL)
	if _save_existed or _bak_existed:
		if not _backup_ok:
			_restore_detail = "backup could not be written; original file untouched"
			return
		var data: PackedByteArray = _read_file(backup_path)
		var ok: bool = _write_file(save_path, data)
		var after: PackedByteArray = _read_file(save_path)
		if ok and after == data:
			_restore_detail = "restored %d bytes from playtest_backup.json" % data.size()
			DirAccess.remove_absolute(backup_path)
			if not _save_existed:
				# The player's only copy was the .bak; it now lives at the main
				# path again and _restore_bak drops the rotated copy.
				_restore_detail += " (recovered from backup-only state)"
		else:
			_restore_detail = "RESTORE FAILED, backup kept at playtest_backup.json"
	else:
		var removed := false
		if FileAccess.file_exists(save_path):
			removed = DirAccess.remove_absolute(save_path) == OK
		if FileAccess.file_exists(backup_path):
			DirAccess.remove_absolute(backup_path)
		_restore_detail = "no pre-existing save; removed run artifact=%s" % str(removed)
	_restore_bak(save_path)


## Put season1.json.bak back the way it was. The run writes progress through
## story.save_progress(), which rotates the real save into .bak, so without this
## the player is left with the harness's progress as their "previous" save.
func _restore_bak(save_path: String) -> void:
	var bak_path: String = save_path + ".bak"
	if _bak_existed and not _save_existed:
		# The player's only copy WAS the .bak and it has just been written back to
		# the main path; restoring it here as well would leave a duplicate.
		if FileAccess.file_exists(bak_path):
			DirAccess.remove_absolute(bak_path)
		return
	if _bak_existed:
		_write_file(bak_path, _bak_original)
	else:
		if FileAccess.file_exists(bak_path):
			DirAccess.remove_absolute(bak_path)
	if FileAccess.file_exists(save_path + ".tmp"):
		DirAccess.remove_absolute(save_path + ".tmp")


func _on_root_exiting() -> void:
	# Run the restore unconditionally, not just once: a script running alongside
	# this one (an auditor's probe) can write the save back after our restore,
	# and the last writer before exit is what the player is left with.
	_restored = false
	_restore_save()


func _check(name: String, ok: bool, detail: String) -> void:
	_checks.append({"name": name, "ok": ok, "detail": detail})


# ---------------------------------------------------------------------------
#  Test body
# ---------------------------------------------------------------------------

func _run() -> void:
	var ps: PackedScene = load("res://scenes/main.tscn")
	if ps == null:
		_check("scene.load", false, "res://scenes/main.tscn failed to load")
		return
	_main = ps.instantiate()
	get_root().add_child(_main)
	for i in 6:
		await process_frame

	var story: Story = _main.get("story") as Story
	var director: Director = _main.get("director") as Director
	var player: Player = _main.get("player") as Player
	var hud: Hud = _main.get("hud") as Hud
	var sun: DirectionalLight3D = _main.get("sun") as DirectionalLight3D
	var ready_ok: bool = story != null and director != null and player != null and hud != null and sun != null
	_check("scene.ready", ready_ok,
		"story=%s director=%s player=%s hud=%s sun=%s" % [
			str(story != null), str(director != null), str(player != null),
			str(hud != null), str(sun != null)])
	if not ready_ok:
		return

	# The save may already carry progress. Clear it in memory only (the file is
	# restored at the end) so all 42 missions can be walked in story order.
	MISSION_COUNT = story.total()
	story.done.clear()
	story.active_id = ""
	_main.set("_pending", "")
	_main.set("_season_done", false)
	_main.call("_place_marker")
	_main.call("_refresh_hud")
	_check("setup.progress_reset", story.done_count() == 0,
		"done_count=%d total=%d" % [story.done_count(), story.total()])

	await _walk_missions(story, director, player, hud)
	await _check_hero_swap(player)
	await _check_vehicle(player)
	_check_night(sun)
	_check_map(hud)


## A point the hero can stand on that is outside EVERY marker's radius.
##
## This used to be `marker + (0, 0.25, 40)` — 40 m up +Z and nothing else. Most
## of the time that was far enough, but m23 sits at (240, -200) and m24 at
## (237.4, -169.7), so m23's retreat point was 9.7 m from m24: inside its 14 m
## reach. Walking "away" from m23 therefore STARTED m24, the walk then saw
## director.active and called it m23's trigger, and finish() completed m24. That
## single overlap is what produced the m23.in_done failure and the two cascading
## season checks.
##
## So: try a ring of directions at REACH+4 first, and only widen if the town is
## too dense. A candidate must also stay outside the radius of every mission
## marker the probe has not completed yet, because those are the ones that can
## fire.
func _retreat_point(marker: Vector3, story: Story) -> Vector3:
	for dist in [DISARM_DIST, DISARM_DIST + 6.0, DISARM_DIST + 14.0, 48.0]:
		for k in 16:
			var a: float = TAU * float(k) / 16.0
			var p: Vector3 = marker + Vector3(cos(a), 0.0, sin(a)) * float(dist)
			p.y = marker.y
			if _clear_of_markers(p, story):
				return p
	# Nothing clean exists (two markers on top of each other in the data).
	# Falling back to the old +Z step is still better than standing on the spot.
	return marker + Vector3(0.0, 0.0, DISARM_DIST + 22.0)


func _clear_of_markers(p: Vector3, story: Story) -> bool:
	for m in story.available():
		var q: Vector3 = story.marker_world(m)
		if Vector2(p.x - q.x, p.z - q.z).length() < DISARM_DIST + 1.0:
			return false
	return true


func _walk_missions(story: Story, director: Director, player: Player, hud: Hud) -> void:
	var walked := 0
	for i in MISSION_COUNT:
		if story.next_mission().is_empty():
			_check("missions.chain", false,
				"next_mission() empty before index %d (done=%d)" % [i, story.done_count()])
			break
		var m: Dictionary = story.next_mission()
		var mid: String = String(m.get("id", ""))
		var marker: Vector3 = story.marker_world(m)
		var target: Vector3 = marker + Vector3(3.0, 0.25, 0.0)
		var before: int = story.done_count()

		# A marker disarms itself when placed, and only re-arms once the player
		# has been outside its radius — that is what stops a follow-up scene from
		# firing on the spot when two markers are close together. So step away
		# first, exactly as a player would, then walk in.
		var away: Vector3 = _retreat_point(marker, story)
		for f in 3:
			player.global_position = away
			var rig_away: Node3D = player.rig
			if rig_away != null:
				rig_away.global_position = away
			await process_frame
		# `_armed` no longer exists. Markers became PER-MARKER: main.gd keeps a
		# `_blocked_ids` set and erases this marker's id when the hero is outside
		# ITS radius, so several pickup points can be live at once without one
		# arming the others. This probe was still reading the removed flag, so all
		# 42 missions reported "armed=false" and the check said the opposite of
		# what it meant to test.
		var blocked: Dictionary = _main.get("_blocked_ids")
		var armed_ok: bool = not blocked.has(mid)
		var auto_ok: bool = not director.active
		_check("m.%s.armed" % mid, armed_ok and auto_ok,
			"left the radius: blocked=%s director.active=%s" % [
				str(blocked.has(mid)), str(director.active)])

		# Walk up to the marker: teleport every frame until the proximity check
		# fires (_check_mission_proximity runs in main._process).
		var triggered := false
		for f in 40:
			player.global_position = target
			var rig: Node3D = player.rig
			if rig != null:
				rig.global_position = target
			await process_frame
			if director.active:
				triggered = true
				break
		_check("m.%s.trigger" % mid, triggered,
			"director.active=%s marker=(%.1f,%.1f) player=(%.1f,%.1f)" % [
				str(director.active), marker.x, marker.z,
				player.global_position.x, player.global_position.z])
		if not triggered:
			print("[playtest] mission %s never started, stopping walk" % mid)
			break

		var lines: int = (m.get("scene", []) as Array).size()
		# The scene opened synchronously inside run_scene (_show_line runs before
		# it returns), so the subtitle must already be up. Assert it before any
		# yield, for the same reason as the bookkeeping checks below.
		var sub_text: String = hud.subtitle_text.text
		_check("m.%s.subtitle" % mid, hud.subtitle_panel.visible and sub_text.length() > 0,
			"panel=%s text_len=%d lines=%d" % [
				str(hud.subtitle_panel.visible), sub_text.length(), lines])
		# A listener must exist exactly when somebody other than the hero has a
		# line. The old test was "fewer than two distinct voices needs nobody",
		# which let a 霍普-only scene play to an empty street.
		var other_lines := _other_voice_lines(m, director)
		var has_other: bool = director.other_rig != null
		# Hold the reference now: the scene below runs to its end, finish() nulls
		# other_rig, and reading it afterwards always said "no listener to free".
		var listener: Node = director.other_rig
		_check("m.%s.listener" % mid, (other_lines > 0) == has_other,
			"non-hero lines=%d other_rig=%s" % [
				other_lines, "<null>" if director.other_rig == null else director.other_rig.name])

		# Drive the whole scene and check that every voice which has a line
		# actually parts its jaw somewhere. The jaw oscillates per syllable while
		# the envelope holds a floor, so the reliable signal is the peak opening
		# reached, not an endpoint delta (which can land on the same phase of the
		# cycle twice).
		#
		# This used to sample 30 frames from whatever line happened to be up and
		# demand that SOMEBODY was speaking at that instant. That only ever passed
		# because narration drove the hero's mouth; once narration stopped animating
		# the hero (it is not him talking), the 23 scenes that open on a narration
		# line sampled an instant with no speaker and failed. Which voice speaks is
		# read from the scene data, and the runtime walk only has to catch the peak.
		var scene_lines: Array = m.get("scene", [])
		var hero_name: String = String(director.call("_hero_name"))
		var want_hero := 0
		var want_other := 0
		for l in scene_lines:
			var w := String((l as Dictionary).get("who", ""))
			if w == "":
				continue
			if w == hero_name:
				want_hero += 1
			else:
				want_other += 1
		var jaw_peak := 0.0
		var oth_peak := 0.0
		var guard := 0
		var press_on := false
		while director.active and guard < 240:
			guard += 1
			jaw_peak = maxf(jaw_peak, _jaw_open(player.rig))
			oth_peak = maxf(oth_peak, _jaw_open(director.other_rig))
			# Alternating press/release fires "advance" every other frame; the
			# director ignores it until the current line has had 0.35 s to read, so
			# the scene advances as soon as it legally can and a four-line scene
			# costs about 22 frames per line instead of several seconds each.
			press_on = not press_on
			if press_on:
				Input.action_press("advance")
			else:
				Input.action_release("advance")
			await process_frame
		Input.action_release("advance")
		# 6 mm of chin travel is a clearly parted mouth, not noise.
		var wants := 0.006
		var hero_ok: bool = want_hero == 0 or jaw_peak > wants
		var other_ok: bool = want_other == 0 or oth_peak > wants
		_check("m.%s.mouth_moves" % mid, hero_ok and other_ok,
			"hero_peak=%.4f other_peak=%.4f lines hero=%d other=%d (need >%.3f for each voice)" % [
				jaw_peak, oth_peak, want_hero, want_other, wants])

		# Everything _on_scene_finished does is synchronous, so assert before
		# yielding again: standing on a shared marker can legitimately auto-start
		# the next mission on the following frame.
		director.finish()

		var after: int = story.done_count()
		var pending: String = String(_main.get("_pending"))
		var marker_mesh: Variant = _main.get("_marker_mesh")
		var next_m: Dictionary = story.next_mission()
		var idle: bool = (not director.active) and director.other_rig == null

		_check("m.%s.done_count" % mid, after == before + 1,
			"before=%d after=%d" % [before, after])
		_check("m.%s.in_done" % mid, story.done.has(mid),
			"done_has_id=%s done=%d" % [str(story.done.has(mid)), story.done.size()])
		_check("m.%s.pending_cleared" % mid, pending == "", "_pending='%s'" % pending)
		_check("m.%s.marker_replaced" % mid, marker_mesh != null or next_m.is_empty(),
			"marker_mesh=%s next=%s" % [str(marker_mesh != null), String(next_m.get("id", "<none>"))])
		_check("m.%s.director_idle" % mid, idle,
			"active=%s other_rig=%s lines=%d" % [
				str(director.active), str(director.other_rig), lines])

		# finish() shrinks the listener over 0.35 s and only then frees it. Wait on
		# wall-clock time, not a frame count: headless frames run at roughly 5 ms,
		# so a 40-frame budget is barely 200 ms and would call a healthy tween a
		# leak. Then prove the node actually left the tree rather than trusting
		# that nulling the reference was enough.
		if listener != null:
			var removed := false
			var deadline: int = Time.get_ticks_msec() + 3000
			var frames_waited := 0
			while Time.get_ticks_msec() < deadline:
				await process_frame
				frames_waited += 1
				if not is_instance_valid(listener) or not listener.is_inside_tree():
					removed = true
					break
			_check("m.%s.listener_freed" % mid, removed,
				"frames=%d valid=%s in_tree=%s" % [
					frames_waited, str(is_instance_valid(listener)),
					str(is_instance_valid(listener) and listener.is_inside_tree())])

		walked += 1
		if walked % 6 == 0:
			print("[playtest] mission %d/%d (%s) done=%d" % [walked, MISSION_COUNT, mid, after])
		await process_frame

	_check("missions.walked", walked == MISSION_COUNT, "walked=%d expected=%d" % [walked, MISSION_COUNT])
	_check("missions.all_done", story.done_count() == MISSION_COUNT,
		"done_count=%d expected=%d" % [story.done_count(), MISSION_COUNT])
	_check("missions.season_complete", bool(_main.get("_season_done")),
		"_season_done=%s next=%s" % [str(_main.get("_season_done")),
			String(story.next_mission().get("id", "<none>"))])
	_check("missions.final_marker_cleared", _main.get("_marker_mesh") == null,
		"marker_mesh=%s" % str(_main.get("_marker_mesh")))


## Jaw opening in metres, measured from how far the jaw tip has swung away from
## its rest position. Zero when the rig has no jaw bone. The jaw is the bone
## whose child (`jaw_end`) is the chin tip, so this is the actual lip gap travel
## rather than an angle whose axis convention would have to be guessed.
func _jaw_open(r: Node3D) -> float:
	if r == null:
		return 0.0
	var rig := r as Rig
	if rig == null or rig.skel == null:
		return 0.0
	var tip: int = rig.skel.find_bone("jaw_end")
	if tip < 0:
		return 0.0
	var posed: Vector3 = rig.skel.get_bone_global_pose(tip).origin
	var rest: Vector3 = rig.skel.get_bone_global_rest(tip).origin
	return posed.distance_to(rest)


## Lines spoken by anyone other than the player's current hero.
func _other_voice_lines(m: Dictionary, director: Director) -> int:
	var hero: String = String(director.call("_hero_name"))
	var n := 0
	for l in (m.get("scene", []) as Array):
		var w: String = String((l as Dictionary).get("who", ""))
		if w != "" and w != hero:
			n += 1
	return n


func _check_hero_swap(player: Player) -> void:
	var old_hero: String = String(_main.get("hero_key"))
	_main.call("_cycle_hero")
	await process_frame
	await process_frame
	var new_hero: String = String(_main.get("hero_key"))
	var rig: Rig = player.rig as Rig
	_check("hero.changed", new_hero != old_hero, "before='%s' after='%s'" % [old_hero, new_hero])
	_check("hero.rig_id", rig != null and String(rig.rig_id) == new_hero,
		"rig_id='%s' hero_key='%s'" % ["<null>" if rig == null else String(rig.rig_id), new_hero])
	_check("hero.rig_in_tree", rig != null and rig.is_inside_tree(),
		"rig=%s in_tree=%s" % [str(rig), "<null>" if rig == null else str(rig.is_inside_tree())])


func _check_vehicle(player: Player) -> void:
	var vehicles: Array = _main.get("vehicles")
	_check("vehicle.exists", vehicles.size() > 0, "count=%d" % vehicles.size())
	if vehicles.is_empty():
		return
	var car: Vehicle = vehicles[0]
	var car_pos: Vector3 = car.global_position
	player.global_position = Vector3(car_pos.x + 2.2, car_pos.y - 0.5, car_pos.z)
	var rig: Node3D = player.rig
	if rig != null:
		rig.global_position = player.global_position
	await process_frame

	_main.call("_toggle_vehicle")
	await process_frame
	_check("vehicle.entered", player.in_vehicle != null,
		"in_vehicle=%s dist_to_car=%.2f" % [str(player.in_vehicle),
			player.global_position.distance_to(car_pos)])
	_check("vehicle.rig_hidden", player.rig != null and not player.rig.visible,
		"rig.visible=%s" % ("<null>" if player.rig == null else str(player.rig.visible)))

	var start_pos: Vector3 = car.global_position
	var max_kmh := 0.0
	Input.action_press("move_forward")
	for f in 120:
		await physics_frame
		max_kmh = maxf(max_kmh, float(car.speed_kmh()))
	Input.action_release("move_forward")
	await physics_frame
	var traveled: float = car.global_position.distance_to(start_pos)
	_check("vehicle.moves", max_kmh > 0.0, "max speed_kmh=%.1f after 120 physics frames" % max_kmh)
	_check("vehicle.travels", traveled > 0.5, "traveled=%.2f m from (%.1f,%.1f)" % [
		traveled, start_pos.x, start_pos.z])

	_main.call("_toggle_vehicle")
	await process_frame
	await process_frame
	var out_pos: Vector3 = player.global_position
	var local: Vector3 = car.global_transform.affine_inverse() * out_pos
	var inside: bool = absf(local.x) < 1.0 and absf(local.z) < 2.2
	_check("vehicle.exited", player.in_vehicle == null,
		"in_vehicle=%s" % str(player.in_vehicle))
	_check("vehicle.rig_visible", player.rig != null and player.rig.visible,
		"rig.visible=%s" % ("<null>" if player.rig == null else str(player.rig.visible)))
	_check("vehicle.outside_body", not inside,
		"local=(%.2f,%.2f,%.2f) inside=%s" % [local.x, local.y, local.z, str(inside)])


func _check_night(sun: DirectionalLight3D) -> void:
	var e0: float = sun.light_energy
	var n0: bool = bool(_main.get("night"))
	_main.call("_toggle_night")
	var n1: bool = bool(_main.get("night"))
	var e1: float = sun.light_energy
	_main.call("_toggle_night")
	var n2: bool = bool(_main.get("night"))
	var e2: float = sun.light_energy
	_check("night.toggle_on", n1 != n0 and n1 and e1 < e0,
		"night=%s energy=%.2f (was %s / %.2f)" % [str(n1), e1, str(n0), e0])
	_check("night.flag_restored", n2 == n0, "night=%s before=%s" % [str(n2), str(n0)])
	_check("night.energy_restored", is_equal_approx(e2, e0),
		"energy=%.3f before=%.3f" % [e2, e0])


func _check_map(hud: Hud) -> void:
	var v0: bool = hud.map_root.visible
	var r1: bool = hud.toggle_map()
	var v1: bool = hud.map_root.visible
	var r2: bool = hud.toggle_map()
	var v2: bool = hud.map_root.visible
	_check("map.opens", r1 and v1 and not v0,
		"before=%s returns=%s visible=%s" % [str(v0), str(r1), str(v1)])
	_check("map.closes", (not r2) and (not v2) and v2 == v0,
		"returns=%s visible=%s before=%s" % [str(r2), str(v2), str(v0)])


# ---------------------------------------------------------------------------
#  Report
# ---------------------------------------------------------------------------

func _finish() -> void:
	_restore_save()
	_check("harness.save_restored",
		not _restore_detail.begins_with("RESTORE FAILED")
			and not _restore_detail.begins_with("backup could not"),
		_restore_detail)

	var total: int = _checks.size()
	var failed: Array = []
	for c in _checks:
		var entry: Dictionary = c
		if not bool(entry.get("ok", false)):
			failed.append(entry)

	print("")
	print("=== PLAYTEST SUMMARY ===")
	print("checks=%d failed=%d" % [total, failed.size()])
	# Per-category rollup, so the summary is readable without 425 lines.
	var cats := {}
	for c in _checks:
		var nm := String((c as Dictionary).get("name", ""))
		var cat := nm.get_slice(".", 2) if nm.begins_with("m.") else nm
		if not cats.has(cat):
			cats[cat] = [0, 0]
		var rec: Array = cats[cat]
		rec[0] += 1
		if not bool((c as Dictionary).get("ok", false)):
			rec[1] += 1
	var keys: Array = cats.keys()
	keys.sort()
	for k in keys:
		var rec: Array = cats[k]
		print("  %-22s n=%3d fail=%d" % [String(k), int(rec[0]), int(rec[1])])
	for c in failed:
		var f: Dictionary = c
		print("FAILED: %s | %s" % [String(f.get("name", "")), String(f.get("detail", ""))])
	if failed.is_empty():
		print("PLAYTEST RESULT: PASS")
	else:
		print("PLAYTEST RESULT: FAIL %d" % failed.size())
	quit()
