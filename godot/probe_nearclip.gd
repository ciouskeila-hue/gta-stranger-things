extends SceneTree
## Is the fan-shaped wedge in the over-the-shoulder frames a near-clip cut?
##
## Two explanations fit a white wedge splitting the foreground body: the capsule
## breaking through the lens' near plane, or the two rigs' shadows/meshes
## intersecting. The distinguishing number is the distance from the lens to every
## visible body, against the camera's own near plane and the rigs' physical
## extents. If a character is inside `near`, the wedge is clipping and belongs to
## the framing; if not, it is something else entirely.

const SAVE_REL := "user://season1.json"
const BACKUP_REL := "user://probe_near_backup.json"


func _initialize() -> void:
	if FileAccess.file_exists(SAVE_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(SAVE_REL),
			ProjectSettings.globalize_path(BACKUP_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(SAVE_REL))
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	for i in 10:
		await process_frame

	var story: Story = main.get("story") as Story
	var player: Player = main.get("player") as Player
	var dir: Director = main.get("director") as Director
	var cam: Camera3D = main.get("camera") as Camera3D
	var mission := {}
	for m in story.available():
		if String((m as Dictionary).get("id", "")) == "m02":
			mission = m
	if mission.is_empty():
		print("m02 not available")
		_restore()
		quit()
		return
	var marker: Vector3 = story.marker_world(mission)
	player.global_position = marker + Vector3(0, 0.3, 14.6)
	player.rig.global_position = player.global_position
	for i in 3:
		await process_frame
	dir.run_scene(mission, player.rig)
	for i in 8:
		await process_frame

	print("camera near=%.3f far=%.1f" % [cam.near, cam.far])
	var other: Node3D = dir.other_rig
	var t0 := Time.get_ticks_msec()
	var last_shot := ""
	while (Time.get_ticks_msec() - t0) / 1000.0 < 20.0 and dir.active:
		await process_frame
		if other == null:
			continue
		var kind := String(dir._shot_kind)
		if kind == last_shot:
			continue
		last_shot = kind
		for i in 12:
			await process_frame
		var hero_pos: Vector3 = player.rig.global_position
		var other_pos: Vector3 = other.global_position
		var cp: Vector3 = cam.global_position
		# Horizontal distance from the lens to each body's vertical axis, and the
		# perpendicular distance to that axis in the horizontal plane. A body inside
		# the near plane shows up as a horizontal distance under `near`.
		var dh := Vector2(cp.x - hero_pos.x, cp.z - hero_pos.z).length()
		var do_ := Vector2(cp.x - other_pos.x, cp.z - other_pos.z).length()
		var hero_chest := hero_pos + Vector3(0, float(player.rig.get("height")) * 0.72, 0)
		var other_chest := other_pos + Vector3(0, float(other.get("height")) * 0.72, 0)
		print("%-8s lens=(%.2f %.2f %.2f) near=%.2f | hero axis d=%.2f chest d=%.2f | other axis d=%.2f chest d=%.2f | fov=%.0f" % [
			kind, cp.x, cp.y, cp.z, cam.near,
			dh, cp.distance_to(hero_chest),
			do_, cp.distance_to(other_chest), cam.fov])
	_restore()
	quit()


func _restore() -> void:
	if FileAccess.file_exists(BACKUP_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(BACKUP_REL),
			ProjectSettings.globalize_path(SAVE_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(BACKUP_REL))