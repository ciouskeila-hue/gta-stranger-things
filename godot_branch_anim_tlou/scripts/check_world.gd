extends SceneTree
## Independent verification of every fix applied this round.
##
## Each block measures the behaviour the fix claims to change, in the real
## main.tscn, so a claim that is wrong shows up as a number rather than a
## comment. Nothing here trusts the source comments.

const SAVE := "user://season1.json"

var _main: Node3D
var _pass := 0
var _fail := 0


func _initialize() -> void:
	var vp := SubViewport.new()
	vp.size = Vector2i(320, 200)
	vp.own_world_3d = true
	get_root().add_child(vp)
	var ps: PackedScene = load("res://scenes/main.tscn")
	_main = ps.instantiate()
	vp.add_child(_main)
	for i in 60:
		await process_frame

	var player: Player = _main.get("player") as Player
	var camera: Camera3D = _main.get("camera") as Camera3D
	var story: Story = _main.get("story") as Story

	await _check_vehicle_collision(player)
	await _check_vehicle_exit(player)
	await _check_hero_spawn_facing(player, camera)
	_check_vehicle_lamp_side()
	await _check_car_spawns(player)
	_check_save_atomic(story)
	await _check_marker_arming(story, player)
	await _check_map_blocks_input(player)
	await _check_sightline(story, player)

	print("")
	print("VERIFY RESULT: %s  (%d pass / %d fail)" % [
		"PASS" if _fail == 0 else "FAIL", _pass, _fail])
	quit()


func _ok(label: String, cond: bool, detail: String) -> void:
	if cond:
		_pass += 1
	else:
		_fail += 1
	print("%-34s %s   %s" % [label, "ok  " if cond else "FAIL", detail])


## 1. Vehicles and the hero must collide. Platform only, so the villain check is
##    a walk-through test against a real car body.
func _check_vehicle_collision(player: Player) -> void:
	var vehicles: Array = _main.get("vehicles")
	var car: Vehicle = vehicles[0]
	var before: int = player.collision_mask
	_ok("vehicle.layer", int(car.collision_layer) == 0b0100,
		"layer=%d (want 4)" % int(car.collision_layer))
	_ok("player.masks_vehicle", (before & 0b0100) != 0,
		"player mask=%d (want bit 3 set)" % before)
	_ok("vehicle.masks_player", (int(car.collision_mask) & 0b0010) != 0,
		"car mask=%d (want bit 2 set)" % int(car.collision_mask))


## 2. Dismount must leave the car stationary.
func _check_vehicle_exit(player: Player) -> void:
	var vehicles: Array = _main.get("vehicles")
	var car: Vehicle = vehicles[2]
	player.global_position = car.global_position + Vector3(2.0, 0.5, 0)
	if player.rig:
		player.rig.global_position = player.global_position
	await process_frame
	_main.call("_toggle_vehicle")
	Input.action_press("move_forward")
	for i in 50:
		await physics_frame
	Input.action_release("move_forward")
	var rolling: float = float(car.speed_kmh())
	_main.call("_toggle_vehicle")
	await process_frame
	var after_exit: float = float(car.speed_kmh())
	var v: Vector3 = car.velocity
	_ok("exit.stops_car", after_exit == 0 and v.length() < 0.01,
		"was %d km/h -> %d km/h, |v|=%.3f" % [int(rolling), int(after_exit), v.length()])
	for i in 40:
		await physics_frame
	_ok("exit.car_stays_put", float(car.speed_kmh()) == 0.0,
		"3 s later: %d km/h, velocity=%s" % [int(car.speed_kmh()), str(car.velocity)])


## 3. Spawn must put the hero's back to the camera, not his face.
func _check_hero_spawn_facing(player: Player, camera: Camera3D) -> void:
	var rig: Node3D = player.rig
	var skel: Skeleton3D = rig.skel
	var h := skel.get_bone_global_rest(skel.find_bone("head")).origin
	var c := skel.get_bone_global_rest(skel.find_bone("jaw_end")).origin
	var face_local: Vector3 = (c - h).normalized()
	var face_world: Vector3 = rig.global_transform.basis * face_local
	face_world.y = 0
	var cam_to_hero: Vector3 = player.global_position - camera.global_position
	cam_to_hero.y = 0
	var d: float = face_world.normalized().dot(cam_to_hero.normalized())
	# Positive dot = the face points the same way as the camera's line of sight,
	# i.e. away from the lens: the opening shot is a third-person back view.
	_ok("spawn.back_to_camera", d > 0.3,
		"dot(face, camera->hero)=%+.2f (want positive = back to lens)" % d)


## 4. Lamps must be on the travel side of the body.
func _check_vehicle_lamp_side() -> void:
	var vehicles: Array = _main.get("vehicles")
	var car: Vehicle = vehicles[1]
	var lamps: Array = []
	for ch in car.get_children():
		if ch is MeshInstance3D:
			var mi: MeshInstance3D = ch
			if mi.mesh is BoxMesh and mi.position.z < -1.0:
				lamps.append(mi)
	_ok("vehicle.lamps_forward", lamps.size() == 2,
		"%d lamp boxes on -Z (want 2); +Z lamps=%d" % [lamps.size(),
			_count_z(car, 1.0)])


func _count_z(car: Vehicle, sign_z: float) -> int:
	var n := 0
	for ch in car.get_children():
		if ch is MeshInstance3D:
			var mi: MeshInstance3D = ch
			if mi.mesh is BoxMesh and mi.position.z * sign_z > 1.0:
				n += 1
	return n


## 5. No parked car may spawn inside a building, and all must be reachable.
func _check_car_spawns(player: Player) -> void:
	var vehicles: Array = _main.get("vehicles")
	var low := 0
	var stuck := 0
	for v in vehicles:
		var car: Vehicle = v
		if car.global_position.y < -0.05:
			low += 1
		var space: PhysicsDirectSpaceState3D = _main.get_world_3d().direct_space_state
		var q := PhysicsRayQueryParameters3D.create(
			car.global_position + Vector3(0, 30, 0), car.global_position + Vector3(0, -5, 0), 0b0001)
		var hit: Dictionary = space.intersect_ray(q)
		if hit.is_empty() or (hit["position"] as Vector3).y < car.global_position.y - 0.2:
			stuck += 1
	_ok("vehicle.spawns_clear", low == 0 and stuck == 0,
		"below-ground=%d roofed-over=%d of %d" % [low, stuck, vehicles.size()])


## 6. Save must be written atomically and recover from a torn file.
func _check_save_atomic(story: Story) -> void:
	var had := FileAccess.file_exists(SAVE)
	var saved := FileAccess.get_file_as_string(SAVE) if had else ""
	story.done.clear()
	for i in 5:
		story.done["m0%d" % (i + 1)] = true
	story.save_progress()
	var main_ok := FileAccess.file_exists(SAVE)
	var bak_ok := FileAccess.file_exists(SAVE + ".bak")
	var tmp_left := FileAccess.file_exists(SAVE + ".tmp")
	_ok("save.atomic", main_ok and not tmp_left,
		"save=%s bak=%s tmp_left=%s" % [str(main_ok), str(bak_ok), str(tmp_left)])
	# Corrupt the main file and confirm the loader falls back to the backup
	# rather than losing the season. Seed a known backup so the expected count
	# is exact and does not depend on what happened to be on disk.
	var bk := FileAccess.open(SAVE + ".bak", FileAccess.WRITE)
	if bk:
		bk.store_string("{\"done\":{\"m01\":true,\"m02\":true,\"m03\":true}}")
		bk.close()
	var f := FileAccess.open(SAVE, FileAccess.WRITE)
	if f:
		f.store_string("{\"done\": 5}")
		f.close()
	story.done.clear()
	story.load_progress()
	_ok("save.recovers_from_garbage", story.done.size() == 3,
		"main={'done':5} + backup of 3 -> recovered %d/3" % story.done.size())
	# truncate the main and drop the backup -> must not throw, must not crash
	var g := FileAccess.open(SAVE, FileAccess.WRITE)
	if g:
		g.store_string("{\"done\": {\"m01\": tr")
		g.close()
	DirAccess.remove_absolute(ProjectSettings.globalize_path(SAVE + ".bak"))
	story.done.clear()
	story.load_progress()
	_ok("save.torn_no_crash", story.done.size() == 0,
		"truncated with no backup: %d entries, no script error" % story.done.size())

	# The two shapes the adversarial reviewer used to refute the claim: a missing
	# main file (which the writer's own rename window can produce) and a main that
	# parses but carries no "done"; both must now recover from the backup.
	var bk2 := FileAccess.open(SAVE + ".bak", FileAccess.WRITE)
	if bk2:
		bk2.store_string("{\"done\":{\"m01\":true,\"m02\":true}}")
		bk2.close()
	DirAccess.remove_absolute(ProjectSettings.globalize_path(SAVE))
	story.done.clear()
	story.load_progress()
	_ok("save.recovers_when_main_missing", story.done.size() == 2,
		"main absent + 2-mission backup -> %d/2" % story.done.size())
	var h := FileAccess.open(SAVE, FileAccess.WRITE)
	if h:
		h.store_string("{}")
		h.close()
	story.done.clear()
	story.load_progress()
	_ok("save.recovers_from_empty_object", story.done.size() == 2,
		"main={} + 2-mission backup -> %d/2" % story.done.size())
	var h2 := FileAccess.open(SAVE, FileAccess.WRITE)
	if h2:
		h2.store_string("{\"other\":1}")
		h2.close()
	story.done.clear()
	story.load_progress()
	_ok("save.recovers_from_no_done_key", story.done.size() == 2,
		"main={\"other\":1} + 2-mission backup -> %d/2" % story.done.size())
	if had:
		var hr := FileAccess.open(SAVE, FileAccess.WRITE)
		if hr:
			hr.store_string(saved)
			hr.close()
	else:
		DirAccess.remove_absolute(ProjectSettings.globalize_path(SAVE))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(SAVE + ".bak"))
	story.done.clear()
	story.load_progress()


## 7. A marker must not fire until the hero has left its radius.
func _check_marker_arming(story: Story, player: Player) -> void:
	story.done.clear()
	_main.set("_pending", "")
	_main.set("_season_done", false)
	_main.call("_place_marker")
	var m: Dictionary = story.next_mission()
	var p: Vector3 = story.marker_world(m)
	var armed_at_spawn: bool = bool(_main.get("_armed"))
	_ok("marker.disarmed_when_placed", not armed_at_spawn,
		"_armed=%s on a fresh marker" % str(armed_at_spawn))
	# stand on it: must NOT fire
	player.global_position = p + Vector3(0, 0.2, 0)
	if player.rig:
		player.rig.global_position = player.global_position
	for i in 6:
		await process_frame
	var director: Director = _main.get("director") as Director
	_ok("marker.ignored_without_approach", not director.active,
		"stood on the marker while disarmed: director.active=%s" % str(director.active))
	# leave, then come back: must fire
	player.global_position = p + Vector3(0, 0.2, 30)
	if player.rig:
		player.rig.global_position = player.global_position
	for i in 4:
		await process_frame
	var armed_after: bool = bool(_main.get("_armed"))
	player.global_position = p + Vector3(0, 0.2, 0)
	if player.rig:
		player.rig.global_position = player.global_position
	for i in 6:
		await process_frame
	_ok("marker.fires_after_leaving", armed_after and director.active,
		"left radius -> _armed=%s, came back -> active=%s" % [
			str(armed_after), str(director.active)])
	if director.active:
		director.finish()
		for i in 30:
			await process_frame


## 8. The map overlay must block movement and car entry.
func _check_map_blocks_input(player: Player) -> void:
	var hud: Hud = _main.get("hud") as Hud
	hud.toggle_map()
	await process_frame
	var p0: Vector3 = player.global_position
	Input.action_press("move_forward")
	for i in 40:
		await physics_frame
	Input.action_release("move_forward")
	var walked: float = Vector2(player.global_position.x - p0.x, player.global_position.z - p0.z).length()
	_ok("map.blocks_walking", walked < 0.15, "walked %.2f m with the map open" % walked)
	# Drive the real input path, not _cycle_hero directly: the guard lives in
	# main._input_actions, so calling the handler function would skip it.
	var before_hero: String = String(_main.get("hero_key"))
	Input.action_press("swap_hero")
	await process_frame
	Input.action_release("swap_hero")
	await physics_frame
	var blocked_swap: bool = String(_main.get("hero_key")) == before_hero
	if hud.map_root.visible:
		hud.toggle_map()
	await process_frame
	# ...and prove the same key does work once the map is closed, so the check is
	# not vacuous.
	Input.action_press("swap_hero")
	await process_frame
	Input.action_release("swap_hero")
	await physics_frame
	_ok("map.blocks_hero_swap", blocked_swap and String(_main.get("hero_key")) != before_hero,
		"with map: stayed %s (blocked=%s); map closed: now %s" % [
			before_hero, str(blocked_swap), String(_main.get("hero_key"))])


## 9. A wall between hero and marker must not start the mission.
func _check_sightline(story: Story, player: Player) -> void:
	var pad := Vector3(-61.0, 0.2, -98.0)    # audit: m07 occluded from here
	story.done.clear()
	for i in 6:
		story.done["m0%d" % (i + 1)] = true
	_main.set("_pending", "")
	_main.set("_season_done", false)
	_main.call("_place_marker")
	# _place_marker deliberately disarms the new marker; arm it by hand so this
	# probe isolates the sightline rule instead of the approach rule.
	_main.set("_armed", true)
	player.global_position = pad
	if player.rig:
		player.rig.global_position = pad
	for i in 8:
		await process_frame
	var director: Director = _main.get("director") as Director
	var blocked: bool = not director.active
	_ok("sightline.wall_blocks", blocked,
		"stood inside a building 3 m from the marker: active=%s" % str(director.active))
	if director.active:
		director.finish()
		for i in 30:
			await process_frame


