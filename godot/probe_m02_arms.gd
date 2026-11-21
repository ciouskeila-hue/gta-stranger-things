extends SceneTree
## Arm state for a SPECIFIC mission, per line, printed once per (line, gesture).
##
## probe_pose_arms.gd silently ranked missions and landed on m03, so it measured
## a rig the captured GIF never shows. The GIF is m02; this one takes the id from
## the MISSION environment variable so the measurement and the picture are of the
## same two characters.
##
## Prints the arm_geo coverage first. An EMPTY arm_geo means `_place_arm` is never
## reached for that rig, the arm bones keep their rest orientation, and a T-posed
## model stands through the whole conversation — which is exactly what the
## captured frames show.

const SECONDS := 24.0


## The save records finished missions, and m02 is finished on this profile. The
## capture probe moves the save aside so it always sees the same opening state;
## this one does the same, or it measures a different scene than the GIF shows.
const SAVE_REL := "user://season1.json"
const BACKUP_REL := "user://probe_m02_backup.json"


func _initialize() -> void:
	if FileAccess.file_exists(SAVE_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(SAVE_REL),
			ProjectSettings.globalize_path(BACKUP_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(SAVE_REL))
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	for i in 8:
		await process_frame

	var story: Story = main.get("story") as Story
	var player: Player = main.get("player") as Player
	var dir: Director = main.get("director") as Director

	var want_id := OS.get_environment("MISSION")
	var mission := {}
	var ids: Array = []
	for m in story.available():
		ids.append(String((m as Dictionary).get("id", "")))
		if String((m as Dictionary).get("id", "")) == want_id:
			mission = m
	if mission.is_empty():
		print("mission %s not available; have %s" % [want_id, str(ids)])
		quit()
		return
	var marker: Vector3 = story.marker_world(mission)
	player.global_position = marker + Vector3(0, 0.3, 14.6)
	player.rig.global_position = player.global_position
	for i in 3:
		await process_frame
	dir.run_scene(mission, player.rig)
	await process_frame
	print("mission %s" % String(mission.get("id", "")))
	_dump("hero", player.rig)
	_dump("other", dir.other_rig)

	var t0 := Time.get_ticks_msec()
	var last := ""
	while (Time.get_ticks_msec() - t0) / 1000.0 < SECONDS and dir.active:
		await process_frame
		if dir.other_rig == null:
			continue
		var line := int(dir._index)
		var key := "%d|%s|%s" % [line, String(player.rig.get("_gesture")),
			String(dir.other_rig.get("_gesture"))]
		if key == last:
			continue
		last = key
		await get_root().get_tree().create_timer(0.5).timeout
		print("--- line %d  who=%s  hero=%s(%s)  other=%s(%s)" % [
			line,
			String(dir._lines[line].get("who", "")) if line < dir._lines.size() else "?",
			String(player.rig.get("_gesture")),
			str(round(float(player.rig.get("_arm_blend")) * 100.0) / 100.0),
			String(dir.other_rig.get("_gesture")),
			str(round(float(dir.other_rig.get("_arm_blend")) * 100.0) / 100.0)])
		_arms("hero", player.rig)
		_arms("other", dir.other_rig)
	_restore()
	quit()


func _restore() -> void:
	if FileAccess.file_exists(BACKUP_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(BACKUP_REL),
			ProjectSettings.globalize_path(SAVE_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(BACKUP_REL))


func _dump(tag: String, rig: Node3D) -> void:
	if rig == null:
		print("%s: no rig" % tag)
		return
	var geo: Dictionary = rig.get("arm_geo")
	var mdl: Node3D = rig.get("model")
	print("%s model=%s  height=%.2f  arm_geo keys=%s" % [
		tag, mdl.name if mdl != null else "?", float(rig.get("height")),
		str(geo.keys())])


func _arms(tag: String, rig: Node3D) -> void:
	var geo: Dictionary = rig.get("arm_geo")
	if geo.is_empty():
		print("  %s: arm_geo EMPTY -> arms never posed (rest pose)" % tag)
		return
	var skel: Skeleton3D = rig.get("skel")
	for side in ["l", "r"]:
		if not geo.has(side):
			continue
		var g: Dictionary = geo[side]
		var i_sh := skel.find_bone(rig.call("model_bone", "upperarm_" + side))
		var i_el := skel.find_bone(rig.call("model_bone", "lowerarm_" + side))
		var i_wr := skel.find_bone(rig.call("model_bone", "hand_" + side))
		if i_sh < 0 or i_el < 0 or i_wr < 0:
			print("  %s %s: bones missing sh=%d el=%d wr=%d" % [tag, side, i_sh, i_el, i_wr])
			continue
		var sh: Vector3 = skel.get_bone_global_pose(i_sh).origin
		var el: Vector3 = skel.get_bone_global_pose(i_el).origin
		var wr: Vector3 = skel.get_bone_global_pose(i_wr).origin
		var rel := wr - sh
		var elbow := rad_to_deg((sh - el).normalized().angle_to((wr - el).normalized()))
		print("  %s %s  arm=%.2f  wrist=(%+.2f %+.2f %+.2f) len=%.2f  elbow=%.0f" % [
			tag, side, float(g["ua"]) + float(g["la"]),
			rel.x, rel.y, rel.z, rel.length(), elbow])