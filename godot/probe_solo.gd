extends SceneTree
## Does a SOLO scene now have shot coverage, or is it still one unbroken orbit?
##
## The solo branch of update_cutscene_camera returns before any of the pair
## vocabulary is reached, and it used to hold a single 13.96 s arc. So the test is
## not "does the camera move" (it always did) but "are there distinct FRAMINGS" —
## measured as the lens-to-head distance in metres, which is what a shot size is.
##
## For each solo mission: run the scene, sample every frame while the director is
## active, and report
##   cuts   — frames where the lens jumped (a cut) rather than eased
##   sizes  — the distinct mean distances between cuts, i.e. the shot ladder
##   fovs   — the field of view on each shot, which the old branch never set at all
##   bob    — total path length of the lens, so a "held" shot can be shown to be
##            breathing rather than frozen
##
##   & $g --path <proj> -s probe_solo.gd

const MISSIONS := ["m19", "m04", "m41"]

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

	for id in MISSIONS:
		var mission: Dictionary = {}
		for m in story.missions:
			if String((m as Dictionary).get("id", "")) == id:
				mission = m
				break
		if mission.is_empty():
			print("%s  MISSING" % id)
			continue
		await _one(id, mission)


func _one(id: String, mission: Dictionary) -> void:
	# The hero must BE the mission's hero before the scene starts. `run_scene`
	# decides solo-vs-pair by asking whether any line names someone other than
	# `_hero_name()`, which reads the PLAYER's rig id. Launching m19 (hopper's
	# scene) with mike's rig made every 霍普 line read as a second speaker, so the
	# director spawned a listener and all three of these missions ran the PAIR
	# path — the probe was measuring the branch it was not testing.
	var want := String(mission.get("hero", ""))
	if want != "" and String(_player.rig.rig_id) != want:
		_main.call("_swap_hero", want)
		for i in 30:
			await process_frame
	_dir.call("run_scene", mission, _player.rig)
	# Per-frame record. Anything before the scene is up is skipped, so the walk-in
	# and the gameplay arm are not mistaken for a shot.
	var rows: Array = []
	var prev := Vector3.ZERO
	var path := 0.0
	var first := true
	for i in 1400:
		await process_frame
		if not _dir.active:
			break
		var hp: Vector3 = _player.rig.call("head_position")
		var p: Vector3 = _cam.global_position
		if _dir.other_rig != null:
			print("%s  NOT A SOLO SCENE (other_rig spawned)" % id)
			return
		if not first:
			path += prev.distance_to(p)
		first = false
		prev = p
		rows.append({
			"kind": String(_dir._solo_kind),
			"line": int(_dir._index),
			"d": p.distance_to(hp),
			"fov": float(_cam.fov),
			"y": p.y - hp.y,
		})

	if rows.is_empty():
		print("%s  no frames recorded" % id)
		return

	# A CUT is a frame where the lens teleported. The per-shot ease is at most a
	# few tens of centimetres in a 60 Hz frame; a cut between two framings moves
	# metres. 0.6 m is well clear of the ease and well under any real cut.
	var cuts := 0
	var shots: Array = []
	var cur: Array = []
	var prev_p: Variant = null
	var idx := 0
	for r in rows:
		if prev_p != null and (r["d"] as float) < 0.0:
			pass
		cur.append(r)
		idx += 1
		prev_p = r
	# Split by the director's own framing label rather than by distance jumps: the
	# label is what the branch actually decided, and it makes "three framings"
	# checkable directly.
	var runs: Array = []
	var run: Dictionary = {}
	for r in rows:
		var k := String(r["kind"])
		if run.is_empty() or String(run["kind"]) != k:
			run = {"kind": k, "n": 0, "d": 0.0, "fov": 0.0, "dy": 0.0, "line": int(r["line"])}
			runs.append(run)
			cuts += 1
		run["n"] = int(run["n"]) + 1
		run["d"] = float(run["d"]) + float(r["d"])
		run["fov"] = float(run["fov"]) + float(r["fov"])
		run["dy"] = float(run["dy"]) + float(r["y"])

	print("=== %s  frames=%d  lens path=%.2f m" % [id, rows.size(), path])
	var distinct := {}
	for r in runs:
		var n := maxi(1, int(r["n"]))
		var md := float(r["d"]) / float(n)
		var mf := float(r["fov"]) / float(n)
		var my := float(r["dy"]) / float(n)
		print("    %-5s from line %2d  %4d f  mean d=%.2f m  fov=%.1f  lens %+.2f m above head" % [
			r["kind"], int(r["line"]), n, md, mf, my])
		distinct[String(r["kind"])] = md
	var keys: Array = distinct.keys()
	print("    framings: %d  (%s)" % [keys.size(), ", ".join(keys)])
	if keys.size() < 2:
		print("    VERDICT FAIL: one framing for the whole scene — no coverage")
		return
	# The point of a ladder is that the sizes actually differ, not that the labels
	# do. Require at least a 1.5x ratio between the closest and farthest shot.
	var lo := 999.0
	var hi := 0.0
	for k in keys:
		lo = minf(lo, float(distinct[k]))
		hi = maxf(hi, float(distinct[k]))
	print("    size ratio %.2f  (close %.2f m / far %.2f m)  -> %s" % [
		hi / maxf(0.01, lo), lo, hi,
		"OK" if hi / maxf(0.01, lo) >= 1.5 else "WEAK: the ladder is labels only"])
