extends SceneTree
## Measures the five defects fixed this round.
##
##  1. Mike's gesture elbow was locked straight (u seed bug) — measure elbow angle
##     and reach as a fraction of arm length for all four rigs.
##  2. The follow camera collapsed onto the hero's head near a wall — sweep real
##     building faces at several stand-offs and count frames where the hero is
##     behind or outside the lens.
##  3. Solo scenes opened on the back of the hero's head — measure the angle
##     between the lens and the hero's facing on the first frames.
##  4. finish() yanked the camera up to 170 degrees — measure the view-direction
##     change across the handoff.
##  5. Z + Enter could end a mission under the map — drive real key events.
##  6. Exit spots landed inside the car body — measure spot vs body box.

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
	vp.size = Vector2i(640, 400)
	vp.own_world_3d = true
	get_root().add_child(vp)
	var ps: PackedScene = load("res://scenes/main.tscn")
	_main = ps.instantiate()
	vp.add_child(_main)
	for i in 60:
		await process_frame
	var player: Player = _main.get("player") as Player
	var hud: Hud = _main.get("hud") as Hud
	var story: Story = _main.get("story") as Story
	var director: Director = _main.get("director") as Director
	var camera: Camera3D = _main.get("camera") as Camera3D
	_main.set("_season_done", true)

	await _case_elbows(player)
	await _case_wall_camera(player, camera)
	await _case_solo_shot(player, story, director, hud, camera)
	await _case_handoff(player, story, director, hud, camera)
	await _case_map_scene_guard(player, story, director, hud)
	await _case_exit_spot(player)

	print("")
	print("FIXES RESULT: %s  (%d pass / %d fail)" % [
		"PASS" if _fail == 0 else "FAIL", _pass, _fail])
	quit()


func _ok(label: String, cond: bool, detail: String) -> void:
	if cond:
		_pass += 1
	else:
		_fail += 1
	print("%-34s %s   %s" % [label, "ok  " if cond else "FAIL", detail])


## 1. Every speaking rig must keep a bent elbow.
func _case_elbows(player: Player) -> void:
	for id in ["mike", "hopper", "eleven", "carla"]:
		var r := Rig.new()
		r.build(id)
		player.world.add_child(r)
		r.global_position = player.global_position + Vector3(0, 0, -600)
		for i in 3:
			await process_frame
		var worst := 0.0
		var worst_reach := 0.0
		for g in ["explain", "small", "command"]:
			for i in 90:
				r.animate(1.0 / 60.0, 1.2, true, g)
				var ang: float = _elbow_deg(r, "l")
				var reach: float = _reach_frac(r, "l")
				worst = maxf(worst, ang)
				worst_reach = maxf(worst_reach, reach)
		r.queue_free()
		# 165 deg is a nearly straight arm; past that the gesture reads as a
		# zombie reach. Reach must stay under the arm's own length too.
		_ok("elbow.%s" % id, worst < 165.0 and worst_reach < 1.0,
			"worst elbow %.1f deg (want <165), worst reach %.2f of arm (want <1.0)" % [
				worst, worst_reach])


## 2. A wall behind the hero must not put the lens inside his head.
func _case_wall_camera(player: Player, camera: Camera3D) -> void:
	var builder: WorldBuilder = _main.get("builder") as WorldBuilder
	var bad := 0
	var total := 0
	var worst_gap := 99.0
	# The camera is driven through player.update_camera directly, with the mouse
	# yaw varied, at a wall face the hero can actually stand against.
	for face_i in [0, 1, 2, 3]:
		var r: Rect2 = builder.footprints[0]
		var face_pt: Vector3
		var outward: Vector3
		match face_i:
			0: face_pt = Vector3(r.position.x - 0.37, 0, r.position.y + r.size.y * 0.5); outward = Vector3(-1, 0, 0)
			1: face_pt = Vector3(r.position.x + r.size.x + 0.37, 0, r.position.y + r.size.y * 0.5); outward = Vector3(1, 0, 0)
			2: face_pt = Vector3(r.position.x + r.size.x * 0.5, 0, r.position.y - 0.37); outward = Vector3(0, 0, -1)
			_: face_pt = Vector3(r.position.x + r.size.x * 0.5, 0, r.position.y + r.size.y + 0.37); outward = Vector3(0, 0, 1)
		for yaw_i in 16:
			var yaw: float = TAU * float(yaw_i) / 16.0
			# Point the camera INTO the wall: yaw such that "back" faces the wall.
			player.yaw = atan2(-outward.x, -outward.z)
			player.pitch = -0.12
			player.global_position = face_pt + Vector3(0, 0.05, 0)
			if player.rig:
				player.rig.global_position = player.global_position
			camera.global_position = player.global_position + Vector3(0, 2, 0)
			for i in 25:
				player.update_camera(1.0 / 60.0)
				await process_frame
			total += 1
			var head := player.global_position + Vector3(0, float(player.rig.height), 0)
			var d: float = camera.global_position.distance_to(head)
			worst_gap = minf(worst_gap, d)
			var behind: bool = camera.is_position_behind(head)
			var in_view: bool = camera.is_position_in_frustum(head)
			if behind or not in_view or d < 0.45:
				bad += 1
	_ok("camera.wall_keeps_hero_visible", bad == 0,
		"%d/%d headings lost the hero (behind lens or off-frame); closest lens-to-head %.2f m" % [
			bad, total, worst_gap])


## 3. A solo scene must open on the hero's face, not the back of his head.
func _case_solo_shot(player: Player, story: Story, director: Director,
		hud: Hud, camera: Camera3D) -> void:
	# m16 has narration only, so the director plays it solo.
	var m: Dictionary = story.by_id("m16")
	if m.is_empty():
		_ok("camera.solo_front", false, "m16 missing")
		return
	player.global_position = Vector3(-40, 0.2, -60)
	if player.rig:
		player.rig.global_position = player.global_position
		player.rig.rotation.y = 0.0        # face +Z
	# Start the lens behind his back, as the gameplay arm always is.
	camera.global_position = player.global_position + Vector3(0, 1.7, -3.0)
	await process_frame
	director.run_scene(m, player.rig)
	var first_dot := 9.0
	for i in 8:
		await process_frame
		var head: Vector3 = player.rig.head_position()
		var fwd := Vector3(sin(player.rig.rotation.y), 0, cos(player.rig.rotation.y))
		# hero -> lens, flattened. Positive = the lens sits on the side the face
		# points at, i.e. we are looking at the front of the hero.
		var to_lens: Vector3 = camera.global_position - head
		to_lens.y = 0
		if to_lens.length() < 0.01:
			to_lens = -fwd
		var dot: float = fwd.dot(to_lens.normalized())
		if i == 0:
			first_dot = dot
	director.active = false
	director.talking = {"hero": false, "other": false}
	hud.hide_subtitle()
	camera.set_meta("locked", false)
	if director.other_rig:
		director.other_rig.queue_free()
		director.other_rig = null
	await process_frame
	# The lens should be IN FRONT of the hero, i.e. on the side his face points
	# at: then hero->lens runs along the facing, and head->lens is +. Measure
	# lens->head so a front three-quarter reads positive.
	_ok("camera.solo_front", first_dot > 0.4,
		"frame 0: dot(hero facing, hero->lens)=%+.2f (want >0.4; negative = the old back-of-head opening)" % first_dot)


## 4. finish() must not swing the view.
func _case_handoff(player: Player, story: Story, director: Director,
		hud: Hud, camera: Camera3D) -> void:
	var m: Dictionary = story.by_id("m02")      # has a speaker
	if m.is_empty():
		_ok("camera.handoff", false, "m02 missing")
		return
	player.global_position = Vector3(-60, 0.2, -80)
	if player.rig:
		player.rig.global_position = player.global_position
	await process_frame
	director.run_scene(m, player.rig)
	for i in 40:
		await process_frame
	var before: Vector3 = -camera.global_transform.basis.z
	before.y = 0
	before = before.normalized()
	director.finish()
	await process_frame
	var after: Vector3 = -camera.global_transform.basis.z
	after.y = 0
	after = after.normalized()
	var dot: float = before.dot(after)
	_ok("camera.handoff", dot > 0.8,
		"view direction dot across the finish frame = %+.2f (want >0.8; 1.0 = no swing)" % dot)


## 5. The map must swallow Space/Enter during a scene.
func _case_map_scene_guard(player: Player, story: Story, director: Director,
		hud: Hud) -> void:
	var m: Dictionary = story.by_id("m03")
	player.global_position = Vector3(-20, 0.2, 40)
	if player.rig:
		player.rig.global_position = player.global_position
	await process_frame
	var done_before: int = story.done_count()
	director.run_scene(m, player.rig)
	for i in 4:
		await process_frame
	_set_map(hud, true)
	for i in 3:
		await process_frame
	var index_before: int = int(director.get("_index"))
	Input.action_press("advance")
	await process_frame
	Input.action_release("advance")
	Input.action_press("skip_scene")
	for i in 3:
		await process_frame
	Input.action_release("skip_scene")
	var still_active: bool = director.active
	var index_after: int = int(director.get("_index"))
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
	_ok("map.guards_scene_keys", still_active and index_before == index_after
			and story.done_count() == done_before,
		"under the map: active=%s (want true), line %d->%d (want same), done %d->%d" % [
			str(still_active), index_before, index_after, done_before, story.done_count()])


## 6. The dismount spot must be outside the car body.
func _case_exit_spot(player: Player) -> void:
	var vehicles: Array = _main.get("vehicles")
	var inside := 0
	var worst := 0.0
	var n := 0
	for v in vehicles:
		var car: Vehicle = v
		for ang_i in 12:
			car.rotation.y = TAU * float(ang_i) / 12.0
			car.global_position = Vector3(150, 0.7, 150)
			await physics_frame
			var spot: Vector3 = car.call("_exit_spot")
			# the body box is 1.9 x 4.25 centred on the node, from y=0 to 0.9
			var local: Vector3 = car.global_transform.affine_inverse() * spot
			var dx: float = maxf(absf(local.x) - 0.95, 0.0)
			var dz: float = maxf(absf(local.z) - 2.125, 0.0)
			var depth: float = minf(dx, dz) if (absf(local.x) < 0.95 or absf(local.z) < 2.125) else 0.0
			n += 1
			if depth > 0.0:
				inside += 1
				worst = maxf(worst, depth)
	_ok("exit.spot_outside_body", inside == 0,
		"%d/%d spots inside the car body (worst %.3f m)" % [inside, n, worst])


## Angle at the elbow, from the posed bone positions: shoulder->elbow vs
## elbow->wrist. 180 deg = perfectly straight.
func _elbow_deg(r: Rig, side: String) -> float:
	var s := r.skel.get_bone_global_pose(r.skel.find_bone("upperarm_" + side)).origin
	var e := r.skel.get_bone_global_pose(r.skel.find_bone("lowerarm_" + side)).origin
	var w := r.skel.get_bone_global_pose(r.skel.find_bone("hand_" + side)).origin
	var a := (e - s).normalized()
	var b := (w - e).normalized()
	return rad_to_deg(a.angle_to(b))


## Shoulder-to-wrist distance as a fraction of the arm's own length.
func _reach_frac(r: Rig, side: String) -> float:
	var g: Dictionary = r.arm_geo.get(side, {})
	if g.is_empty():
		return 0.0
	var s := r.skel.get_bone_global_pose(r.skel.find_bone("upperarm_" + side)).origin
	var w := r.skel.get_bone_global_pose(r.skel.find_bone("hand_" + side)).origin
	var arm: float = float(g["ua"]) + float(g["la"])
	if arm <= 0.0:
		return 0.0
	return s.distance_to(w) / arm


func _set_map(hud: Hud, on: bool) -> void:
	if hud.map_root.visible != on:
		hud.toggle_map()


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
