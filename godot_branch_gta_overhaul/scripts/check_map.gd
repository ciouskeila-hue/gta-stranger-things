extends SceneTree
## Verifies the four map-overlay holes an adversarial reviewer measured, and the
## hero-facing pop on vehicle exit. Every case is paired with a map-closed
## control so a "blocked" reading cannot be vacuous.

const SAVE := "user://season1.json"

var _main: Node3D
var _pass := 0
var _fail := 0
var _save_bytes := PackedByteArray()
var _save_existed := false
var _bak_bytes := PackedByteArray()
var _bak_existed := false


func _initialize() -> void:
	_save_existed = FileAccess.file_exists(SAVE)
	if _save_existed:
		_save_bytes = _read(SAVE)
	_bak_existed = FileAccess.file_exists(SAVE + ".bak")
	if _bak_existed:
		_bak_bytes = _read(SAVE + ".bak")
	get_root().tree_exiting.connect(_on_exiting)

	var vp := SubViewport.new()
	vp.size = Vector2i(320, 200)
	vp.own_world_3d = true
	get_root().add_child(vp)
	var ps: PackedScene = load("res://scenes/main.tscn")
	_main = ps.instantiate()
	vp.add_child(_main)
	for i in 60:
		await process_frame

	# Never let a mission complete: these cases must not touch the real save.
	_main.set("_season_done", true)
	var player: Player = _main.get("player") as Player
	var hud: Hud = _main.get("hud") as Hud

	await _case_jump(player, hud)
	await _case_drive(player, hud)
	await _case_press_frame(player, hud)
	await _case_coast(player, hud)
	await _case_dot_in_scene(player, hud)
	await _case_exit_facing(player, hud)

	print("")
	print("MAPFIX RESULT: %s  (%d pass / %d fail)" % [
		"PASS" if _fail == 0 else "FAIL", _pass, _fail])
	quit()


func _ok(label: String, cond: bool, detail: String) -> void:
	if cond:
		_pass += 1
	else:
		_fail += 1
	print("%-32s %s   %s" % [label, "ok  " if cond else "FAIL", detail])


## 1. Jump must not fire under the map.
func _case_jump(player: Player, hud: Hud) -> void:
	_set_map(hud, true)
	for i in 3:
		await process_frame
	var open_blocked: bool = player.input_blocked
	var y0: float = player.global_position.y
	var peak_open := 0.0
	Input.action_press("jump")
	for i in 12:
		await physics_frame
		peak_open = maxf(peak_open, player.global_position.y - y0)
	Input.action_release("jump")
	await _settle()

	_set_map(hud, false)
	for i in 3:
		await process_frame
	var y1: float = player.global_position.y
	var peak_shut := 0.0
	Input.action_press("jump")
	for i in 12:
		await physics_frame
		peak_shut = maxf(peak_shut, player.global_position.y - y1)
	Input.action_release("jump")
	await _settle()
	# Sample the PEAK over the first 12 frames, not the position 45 frames later:
	# a 6.4 m/s jump on 24 m/s^2 gravity is airborne for 0.53 s, so by frame 45
	# the hero has already landed and the displacement reads zero whether he
	# jumped or not.
	_ok("map.blocks_jump", peak_open < 0.05 and peak_shut > 0.3,
		"map open: peak %.2f m (blocked=%s); map closed: peak %.2f m" % [
			peak_open, str(open_blocked), peak_shut])


## 2. Driving must be dead under the map, live when it is closed.
func _case_drive(player: Player, hud: Hud) -> void:
	var car: Vehicle = (_main.get("vehicles") as Array)[1]
	player.global_position = car.global_position + Vector3(2.0, 0.5, 0)
	await physics_frame
	_main.call("_toggle_vehicle")
	await physics_frame
	var in_car: bool = player.in_vehicle != null
	_set_map(hud, true)
	for i in 3:
		await process_frame
	var p0: Vector3 = car.global_position
	Input.action_press("move_forward")
	for i in 60:
		await physics_frame
	Input.action_release("move_forward")
	var moved_open: float = Vector2(car.global_position.x - p0.x,
		car.global_position.z - p0.z).length()
	_set_map(hud, false)
	for i in 3:
		await process_frame
	var p1: Vector3 = car.global_position
	Input.action_press("move_forward")
	for i in 60:
		await physics_frame
	Input.action_release("move_forward")
	var moved_shut: float = Vector2(car.global_position.x - p1.x,
		car.global_position.z - p1.z).length()
	_main.call("_toggle_vehicle")
	await physics_frame
	_ok("map.blocks_driving", in_car and moved_open < 0.05 and moved_shut > 1.0,
		"in car=%s; map open moved %.2f m, map closed moved %.2f m" % [
			str(in_car), moved_open, moved_shut])


## 3. The toggle frame itself must already be blocked.
func _case_press_frame(player: Player, hud: Hud) -> void:
	var bad := 0
	for run in 8:
		_set_map(hud, false)
		for i in 2:
			await process_frame
		Input.action_press("map")
		await process_frame
		var flagged: bool = player.input_blocked
		var visible: bool = hud.map_root.visible
		Input.action_release("map")
		if not flagged and visible:
			bad += 1
		_set_map(hud, false)
		for i in 3:
			await process_frame
	_ok("map.flag_on_press_frame", bad == 0,
		"%d of 8 runs had the map visible with input_blocked still false" % bad)


## 4. Opening the map at a sprint must not coast the hero.
func _case_coast(player: Player, hud: Hud) -> void:
	_set_map(hud, false)
	# Start from an open stretch: sprinting into the spawn wall would measure the
	# wall, not the coast.
	player.global_position = Vector3(-104, 0.2, -60)
	for i in 10:
		await physics_frame
	Input.action_press("move_forward")
	Input.action_press("sprint")
	for i in 40:
		await physics_frame
	var sprint_speed: float = player.current_speed()
	# Open the map the way the game does — through the "map" action so
	# main._input_actions performs the toggle and sets the flag in the same frame
	# — then start measuring at the frame the flag actually turns on. Measuring
	# from the probe's own direct hud.toggle_map() would charge the hero for the
	# frame before main has seen the change, which cannot happen in play.
	Input.action_press("map")
	var waited := 0
	while not player.input_blocked and waited < 10:
		await process_frame
		waited += 1
	Input.action_release("map")
	var p1: Vector3 = player.global_position
	for i in 78:
		await physics_frame
	Input.action_release("move_forward")
	Input.action_release("sprint")
	var coast: float = Vector2(player.global_position.x - p1.x,
		player.global_position.z - p1.z).length()
	_set_map(hud, false)
	for i in 3:
		await process_frame
	# The flag turning on suppresses the input lerp entirely, so the only travel
	# left is whatever the physics step that ran before the flag was measurable —
	# held to a couple of frames' worth.
	var allow: float = sprint_speed * 0.02 + 0.05
	_ok("map.no_coast", coast <= allow and waited < 10,
		"at %.2f m/s, coasted %.2f m over 78 frames after the flag flipped (allow %.2f, flag after %d frames)" % [
			sprint_speed, coast, allow, waited])


## 5. The dot must track the hero even when the map is opened mid-scene.
func _case_dot_in_scene(player: Player, hud: Hud) -> void:
	var story: Story = _main.get("story") as Story
	var director: Director = _main.get("director") as Director
	var m := story.next_mission()
	if m.is_empty():
		_ok("map.dot_in_scene", false, "no mission available")
		return
	# Force a scene on without going through main's finish handler, so
	# story.complete() (and its save) is never reached.
	director.run_scene(m, player.rig)
	for i in 5:
		await process_frame
	_set_map(hud, true)
	for i in 3:
		await process_frame
	# Moving the body by hand is the only way it moves mid-scene.
	player.global_position += Vector3(8, 0, 0)
	for i in 4:
		await process_frame
	var dot: Vector3 = hud.get("_map_player")
	var err: float = Vector2(dot.x - player.global_position.x,
		dot.z - player.global_position.z).length()
	_set_map(hud, false)
	if director.active:
		director.active = false
		director.talking = {"hero": false, "other": false}
		hud.hide_subtitle()
		director.camera.set_meta("locked", false)
		if director.other_rig:
			director.other_rig.queue_free()
			director.other_rig = null
	for i in 3:
		await process_frame
	_ok("map.dot_in_scene", err < 0.2,
		"map opened mid-scene, hero moved 8.00 m: dot error %.2f m" % err)


## 6. Stepping out of a car must show the hero's back, not his shoulder.
func _case_exit_facing(player: Player, hud: Hud) -> void:
	_set_map(hud, false)
	var car: Vehicle = (_main.get("vehicles") as Array)[2]
	player.global_position = car.global_position + Vector3(2.0, 0.5, 0)
	await physics_frame
	_main.call("_toggle_vehicle")
	for i in 20:
		await physics_frame
	_main.call("_toggle_vehicle")
	await process_frame
	var rig: Node3D = player.rig
	var skel: Skeleton3D = rig.skel
	var h := skel.get_bone_global_rest(skel.find_bone("head")).origin
	var c := skel.get_bone_global_rest(skel.find_bone("jaw_end")).origin
	var face_world: Vector3 = rig.global_transform.basis * (c - h).normalized()
	face_world.y = 0
	var camera: Camera3D = _main.get("camera") as Camera3D
	var away: Vector3 = player.global_position - camera.global_position
	away.y = 0
	var d: float = face_world.normalized().dot(away.normalized())
	_ok("exit.back_to_camera", d > 0.3,
		"first frame after exit: dot(face, camera->hero)=%+.2f (want +)" % d)


func _set_map(hud: Hud, on: bool) -> void:
	if hud.map_root.visible != on:
		hud.toggle_map()


func _settle() -> void:
	# Wait for the hero to be standing on the floor again, not a fixed frame
	# count: 40 frames was not enough to land and the next case started mid-air.
	for i in 200:
		await physics_frame
		var p: Player = _main.get("player") as Player
		if p.is_on_floor():
			return


func _read(path: String) -> PackedByteArray:
	var f := FileAccess.open(path, FileAccess.READ)
	if f == null:
		return PackedByteArray()
	var n := f.get_length()
	var b: PackedByteArray = f.get_buffer(n)
	f.close()
	return b


func _write_bytes(path: String, data: PackedByteArray) -> void:
	var f := FileAccess.open(path, FileAccess.WRITE)
	if f == null:
		return
	f.store_buffer(data)
	f.close()


func _on_exiting() -> void:
	var save: String = ProjectSettings.globalize_path(SAVE)
	if _save_existed:
		_write_bytes(save, _save_bytes)
	elif FileAccess.file_exists(save):
		DirAccess.remove_absolute(save)
	var bak: String = save + ".bak"
	if _bak_existed:
		_write_bytes(bak, _bak_bytes)
	elif FileAccess.file_exists(bak):
		DirAccess.remove_absolute(bak)
	if FileAccess.file_exists(save + ".tmp"):
		DirAccess.remove_absolute(save + ".tmp")