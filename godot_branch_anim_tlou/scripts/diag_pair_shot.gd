extends SceneTree
## Reports exactly where the pair-shot camera, the speaker and the listener are
## on the first frames of m13, plus the pitch, so the framing can be judged from
## numbers rather than from one screenshot.

var _main: Node3D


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
	var story: Story = _main.get("story") as Story
	var director: Director = _main.get("director") as Director
	var player: Player = _main.get("player") as Player
	var camera: Camera3D = _main.get("camera") as Camera3D
	story.done.clear()

	var m: Dictionary = story.by_id("m13")
	# Unlock it the way scene_shot does: the marker is only placed for
	# story.next_mission(), so every earlier mission has to be done in memory.
	for mm in story.missions:
		if String(mm.get("id", "")) == "m13":
			break
		story.done[String(mm.get("id", ""))] = true
	_main.call("_place_marker")
	_main.call("_refresh_hud")
	print("m13 lines:")
	for l in (m.get("scene", []) as Array):
		print("   [%s] %s" % [l.get("who", ""), l.get("text", "")])
	var mk: Vector3 = story.marker_world(m)
	# Arm the marker the way a player does: stand well outside the radius first.
	for f in 3:
		player.global_position = mk + Vector3(0.0, 0.25, 40.0)
		player.rig.global_position = player.global_position
		await process_frame
	player.global_position = mk + Vector3(3.0, 0.25, 0)
	player.rig.global_position = player.global_position
	player.yaw = atan2(-(mk.x - player.global_position.x), -(mk.z - player.global_position.z))
	for i in 90:
		await process_frame
		if director.active:
			break
	print("active=%s solo=%s" % [str(director.active), str(director.solo)])
	for f in 6:
		var hero: Vector3 = player.rig.head_position()
		var oth := Vector3.ZERO
		if director.other_rig:
			oth = director.other_rig.head_position()
		var cam: Vector3 = camera.global_position
		var fwd: Vector3 = -camera.global_transform.basis.z
		var pitch: float = rad_to_deg(asin(clampf(fwd.y, -1.0, 1.0)))
		# Project both heads into screen space to see the actual framing.
		var hs: Vector2 = camera.unproject_position(hero)
		var os: Vector2 = camera.unproject_position(oth)
		print("f%d talking=%s" % [f, str(director.talking)])
		print("   hero_head=%s screen=%s" % [str(hero.round()), str(hs.round())])
		print("   oth_head =%s screen=%s" % [str(oth.round()), str(os.round())])
		print("   cam=%s  pitch=%+.1f deg  dist_hero=%.2f dist_oth=%.2f  fov=%.1f" % [
			str(cam.round()), pitch, cam.distance_to(hero), cam.distance_to(oth), camera.fov])
		await process_frame
	quit()