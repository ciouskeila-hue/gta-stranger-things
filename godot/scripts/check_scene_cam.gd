extends SceneTree
## Frames every mission's conversation with all three heroes and measures the shot.
##
## The director used to decide "solo" by counting distinct voices, which sent
## every scene whose only voice was somebody other than the player off to the
## solo orbit with nobody standing there. The new rule asks whether anyone but
## the hero has a line, so those scenes now play as a two-shot — a shot that has
## never been exercised for them. This walks all 42 scenes under 麦克, 霍普 and
## 十一 and reports, for each: who is on screen, whether the speaker's head is in
## front of the lens and inside the frame, how far the lens is from that head,
## and whether the lens is buried in geometry.

var _main: Node3D
var _story: Story
var _director: Director
var _player: Player
var _camera: Camera3D
var _hud: Hud


func _initialize() -> void:
	var vp := SubViewport.new()
	vp.size = Vector2i(640, 400)
	vp.own_world_3d = true
	get_root().add_child(vp)
	var ps: PackedScene = load("res://scenes/main.tscn")
	_main = ps.instantiate()
	vp.add_child(_main)
	for i in 60:
		await process_frame
	_story = _main.get("story") as Story
	_director = _main.get("director") as Director
	_player = _main.get("player") as Player
	_camera = _main.get("camera") as Camera3D
	_hud = _main.get("hud") as Hud
	_main.set("_season_done", true)
	_story.done.clear()

	var bad_total := 0
	for hero in ["mike", "hopper", "eleven"]:
		_set_hero(hero)
		var bad := 0
		var solo_n := 0
		var pair_n := 0
		var worst_gap := 99.0
		var worst_line := ""
		for m in _story.missions:
			var id := String((m as Dictionary).get("id", ""))
			var hero_name := String(_director.call("_hero_name"))
			var hero_lines := 0
			var other_lines := 0
			for l in (m.get("scene", []) as Array):
				var w := String((l as Dictionary).get("who", ""))
				if w == "":
					continue
				if w == hero_name:
					hero_lines += 1
				else:
					other_lines += 1
			# Stand on the marker so the listener spawns where it actually will.
			var mk: Vector3 = _story.marker_world(m)
			_player.global_position = mk + Vector3(2.4, 0.2, 0.0)
			_player.rig.global_position = _player.global_position
			await process_frame
			_director.run_scene(m, _player.rig)
			await process_frame
			var is_solo: bool = _director.solo
			if is_solo:
				solo_n += 1
			else:
				pair_n += 1
			# The listener must exist exactly when a non-hero voice has a line.
			var has_rig: bool = _director.other_rig != null
			if (other_lines > 0) != has_rig:
				bad += 1
				print("  %s %s  LISTENER MISMATCH other=%d rig=%s" % [
					hero.to_upper(), id, other_lines, str(has_rig)])
			# Let the shot settle, sampling the worst frame of the first 40.
			var worst_here := 99.0
			var problems: Array = []
			for f in 40:
				var subject: Vector3
				if _director.talking.get("hero", false) or _director.other_rig == null:
					subject = _player.rig.head_position()
				else:
					subject = _director.other_rig.head_position()
				var gap: float = _camera.global_position.distance_to(subject)
				worst_here = minf(worst_here, gap)
				if _camera.is_position_behind(subject):
					if not problems.has("behind"):
						problems.append("behind")
				elif not _camera.is_position_in_frustum(subject):
					if not problems.has("off_frame"):
						problems.append("off_frame")
				if gap < 0.55 and not problems.has("too_close"):
					problems.append("too_close=%.2f" % gap)
				if _camera_in_wall():
					if not problems.has("in_wall"):
						problems.append("in_wall")
				await process_frame
			if not problems.is_empty():
				bad += 1
				print("  %s %s  %s  gap=%.2f  lines hero=%d other=%d solo=%s" % [
					hero.to_upper(), id, ",".join(problems), worst_here,
					hero_lines, other_lines, str(is_solo)])
			if worst_here < worst_gap:
				worst_gap = worst_here
				worst_line = "%s %s" % [hero, id]
			_director.finish()
			await process_frame
			if _director.other_rig:
				_director.other_rig.queue_free()
				_director.other_rig = null
			for f in 3:
				await process_frame
		print("%-8s scenes solo=%d pair=%d   framing problems=%d   closest lens-to-head %.2f m (%s)" % [
			hero, solo_n, pair_n, bad, worst_gap, worst_line])
		bad_total += bad
	print("SCENECAM RESULT: %s (%d problems over 126 scenes)" % [
		"PASS" if bad_total == 0 else "FAIL", bad_total])
	quit()


## Is the lens inside solid geometry? Cast a short probe in six directions and
## count how many leave without hitting anything.
func _camera_in_wall() -> bool:
	var space := _main.get_world_3d().direct_space_state
	if space == null:
		return false
	var out := 0
	for dir in [Vector3.RIGHT, Vector3.LEFT, Vector3.UP, Vector3.DOWN, Vector3.FORWARD, Vector3.BACK]:
		var q := PhysicsRayQueryParameters3D.create(
			_camera.global_position, _camera.global_position + dir * 0.25, 0b0001)
		if space.intersect_ray(q).is_empty():
			out += 1
	return out == 0


func _set_hero(id: String) -> void:
	_main.call("_spawn_hero", id, Vector3(-104, 0.2, -108))