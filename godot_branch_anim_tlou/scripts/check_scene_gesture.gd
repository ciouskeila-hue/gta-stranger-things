extends SceneTree
## Measures hand motion through the REAL cutscene path.
##
## Every previous gesture test called Rig.animate() directly with a gesture name
## and measured the result. That proves the IK solver works; it does not prove the
## director feeds it. A two-shot scene prints a listener standing beside the hero
## and a hero answering, and both are supposed to wave a hand while they talk —
## the user asked for "摆手势" explicitly. So this walks three missions end to end
## and records the actual world-space travel of each speaker's hand, plus the jaw,
## frame by frame.

var _main: Node3D
var _story: Story
var _director: Director
var _player: Player
var _hud: Hud
var _pass := 0
var _fail := 0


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
	_hud = _main.get("hud") as Hud
	_main.set("_season_done", true)
	_story.done.clear()

	# m02 is 麦克 + 乔伊斯 (a hero line and a listener line), m13 is 麦克 + 十一.
	for id in ["m02", "m13"]:
		await _measure(id)
	# 霍普 is the hero in most scenes, so check one where she speaks to someone.
	var rig0: Node3D = _player.rig
	_main.call("_spawn_hero", "hopper", Vector3(-104, 0.2, -108))
	await process_frame
	if rig0:
		rig0.queue_free()
	await _measure("m03")

	print("")
	print("GESTURE RESULT: %s  (%d pass / %d fail)" % [
		"PASS" if _fail == 0 else "FAIL", _pass, _fail])
	quit()


func _measure(mid: String) -> void:
	var m: Dictionary = _story.by_id(mid)
	if m.is_empty():
		_ok("%s.present" % mid, false, "mission missing")
		return
	var mk: Vector3 = _story.marker_world(m)
	_player.global_position = mk + Vector3(2.4, 0.2, 0.0)
	_player.rig.global_position = _player.global_position
	await process_frame
	_director.run_scene(m, _player.rig)
	await process_frame
	var hero_name: String = String(_director.call("_hero_name"))
	var hero_lines := 0
	var other_lines := 0
	for l in (m.get("scene", []) as Array):
		var w := String((l as Dictionary).get("who", ""))
		if w == hero_name:
			hero_lines += 1
		elif w != "":
			other_lines += 1

	var hero_hand_prev := Vector3.ZERO
	var other_hand_prev := Vector3.ZERO
	var hero_hand_travel := 0.0
	var other_hand_travel := 0.0
	var hero_jaw_peak := 0.0
	var other_jaw_peak := 0.0
	var have_prev := false
	var guard := 0
	var press_on := false
	while _director.active and guard < 240:
		guard += 1
		var hh: Vector3 = _hand(_player.rig)
		var oh: Vector3 = _hand(_director.other_rig)
		if have_prev:
			hero_hand_travel += hh.distance_to(hero_hand_prev)
			if _director.other_rig:
				other_hand_travel += oh.distance_to(other_hand_prev)
		hero_hand_prev = hh
		other_hand_prev = oh
		have_prev = true
		hero_jaw_peak = maxf(hero_jaw_peak, _jaw(_player.rig))
		other_jaw_peak = maxf(other_jaw_peak, _jaw(_director.other_rig))
		press_on = not press_on
		if press_on:
			Input.action_press("advance")
		else:
			Input.action_release("advance")
		await process_frame
	Input.action_release("advance")
	_director.finish()
	await process_frame
	if _director.other_rig:
		_director.other_rig.queue_free()
		_director.other_rig = null
	for f in 3:
		await process_frame

	# Thresholds: casual speech moves the explaining hand tens of centimetres.
	# 5 cm is the floor below which the hand is effectively pinned to the side.
	var hero_ok: bool = hero_lines == 0 or hero_hand_travel > 0.05
	var other_ok: bool = other_lines == 0 or other_hand_travel > 0.05
	_ok("%s.gestures" % mid, hero_ok and other_ok,
		"hero hand %.3f m / jaw %.3f m (%d lines), other hand %.3f m / jaw %.3f m (%d lines)" % [
			hero_hand_travel, hero_jaw_peak, hero_lines,
			other_hand_travel, other_jaw_peak, other_lines])


func _hand(r: Node3D) -> Vector3:
	if r == null:
		return Vector3.ZERO
	var rig := r as Rig
	if rig == null or rig.skel == null:
		return Vector3.ZERO
	var idx: int = rig.skel.find_bone("hand_r")
	if idx < 0:
		return Vector3.ZERO
	return rig.skel.get_bone_global_pose(idx).origin


func _jaw(r: Node3D) -> float:
	if r == null:
		return 0.0
	var rig := r as Rig
	if rig == null or rig.skel == null:
		return 0.0
	var tip: int = rig.skel.find_bone("jaw_end")
	if tip < 0:
		return 0.0
	return rig.skel.get_bone_global_pose(tip).origin.distance_to(
		rig.skel.get_bone_global_rest(tip).origin)


func _ok(label: String, cond: bool, detail: String) -> void:
	if cond:
		_pass += 1
	else:
		_fail += 1
	print("%-22s %s   %s" % [label, "ok  " if cond else "FAIL", detail])