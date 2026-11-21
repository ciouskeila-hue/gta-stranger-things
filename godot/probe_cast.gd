extends SceneTree
## Does every speaker in a multi-partner scene get their own body, and does the
## shot cut to the body whose line it is?
##
## Before this, `_spawn_listener` materialised only the FIRST non-hero name in the
## script. m01 names 达斯汀, 卢卡斯 and 威尔; only 达斯汀 existed, so every later
## line was mouthed by 达斯汀 and framed on 达斯汀 while the subtitle named someone
## else. This probe runs such a mission and, per line, records
##   - how many rigs the director actually spawned
##   - whether `other_rig` is the rig that `cast[who]` maps to
##   - the straight-line distance between the partner and the hero at that line
##     (a wrong-body bug is invisible in a count; a body on top of the hero is not)
##
##   & $g --path <proj> -s probe_cast.gd

const MISSIONS := ["m01", "m36"]

var _main: Node3D
var _dir: Director
var _player: Player


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	_main = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	get_root().add_child(_main)
	for i in 30:
		await process_frame
	get_root().size = Vector2i(640, 360)
	_main.call("freeze_quality", 0.45, 2)
	if bool(_main.get("night")):
		_main.call("_toggle_night")
	_dir = _main.get("director") as Director
	_player = _main.get("player") as Player
	var story: Story = _main.get("story") as Story

	for id in MISSIONS:
		var m: Dictionary = story.by_id(id)
		if m.is_empty():
			print("%s  MISSING" % id)
			continue
		var want := String(m.get("hero", ""))
		if want != "" and String(_player.rig.rig_id) != want:
			_main.call("_swap_hero", want)
			for i in 30:
				await process_frame
		await _one(id, m)


func _one(id: String, m: Dictionary) -> void:
	_dir.call("run_scene", m, _player.rig)
	var names := _dir.call("_speakers") as Array
	print("=== %s  hero=%s  cast=%d (%s)" % [
		id, String(_player.rig.rig_id), names.size(), ", ".join(names)])
	if names.size() < 2:
		print("    NOT A MULTI-PARTNER MISSION — nothing to test")
		return

	# Spacing: the nearest pair of bodies. Anything under 0.75 m is two people
	# standing inside each other, which is what a naive "spawn all at the first
	# one's spot" does.
	var pts: Array = []
	for w in names:
		var r: Node3D = _dir.cast.get(w)
		if r == null:
			print("    FAIL: no rig for %s" % w)
			return
		pts.append(r.global_position)
	var near := 99.0
	for i in pts.size():
		for j in range(i + 1, pts.size()):
			near = minf(near, (pts[i] as Vector3).distance_to(pts[j] as Vector3))
	print("    cast size %d  nearest pair %.2f m  -> %s" % [
		_names_ok(names), near, "OK" if near >= 0.75 else "OVERLAPPING"])

	# Per-line: is `other_rig` the body the subtitle names?
	var wrong := 0
	var lines := 0
	var last := -1
	var hero_d: Array = []
	for i in 1400:
		await process_frame
		if not _dir.active:
			break
		var idx := int(_dir._index)
		if idx == last:
			continue
		last = idx
		var ls: Array = _dir._lines
		if idx >= ls.size():
			break
		var who := String((ls[idx] as Dictionary).get("who", ""))
		var hero := String(_dir.call("_hero_name"))
		if who == "" or who == hero:
			continue
		lines += 1
		var partner: Node3D = _dir.other_rig
		var want_rig: Node3D = _dir.cast.get(who)
		var ok: bool = partner != null and partner == want_rig
		if not ok:
			wrong += 1
		if partner != null and is_instance_valid(partner):
			hero_d.append(partner.global_position.distance_to(_player.global_position))
		print("    line %2d  who=%-4s  partner=%s  %s" % [
			idx, who,
			"<none>" if partner == null else String(partner.rig_id),
			"OK" if ok else "WRONG BODY"])
	print("    %d/%d lines framed on the right body  -> %s" % [
		lines - wrong, lines, "OK" if wrong == 0 else "FAIL"])
	if not hero_d.is_empty():
		var lo := 99.0
		var hi := 0.0
		for d in hero_d:
			lo = minf(lo, float(d))
			hi = maxf(hi, float(d))
		print("    partner-to-hero %.2f .. %.2f m" % [lo, hi])


func _names_ok(names: Array) -> int:
	var n := 0
	for w in names:
		if _dir.cast.has(String(w)):
			n += 1
	return n