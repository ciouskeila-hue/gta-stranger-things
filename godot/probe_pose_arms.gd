extends SceneTree
## Measures the speaking POSE, not just the framing.
##
## The captured GIF showed both characters standing with their arms held out
## sideways for whole lines — a scarecrow, not a gesture. That is either the
## gesture targets being unreachable (the IK straightens the elbow and the hand
## stops short) or the gesture never being applied at all. This prints, per line,
## which gesture is live, how far the arm blend has come up, where the hand
## actually ended up relative to its shoulder, and the elbow's interior angle:
## 180 deg is a locked-straight arm.

const SECONDS := 26.0


func _initialize() -> void:
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	for i in 8:
		await process_frame

	var story: Story = main.get("story") as Story
	var player: Player = main.get("player") as Player
	var dir: Director = main.get("director") as Director

	var mission := {}
	var best_open := INF
	for m in story.available():
		var mm: Dictionary = m
		var sc: Array = mm.get("scene", [])
		if sc.size() < 4:
			continue
		var open := maxf(1.5, String((sc[0] as Dictionary).get("text", "")).length() / 5.2)
		if open < best_open:
			best_open = open
			mission = mm
	if mission.is_empty():
		print("no mission")
		quit()
		return
	var marker: Vector3 = story.marker_world(mission)
	player.global_position = marker + Vector3(0, 0.3, 14.6)
	player.rig.global_position = player.global_position
	for i in 3:
		await process_frame
	dir.run_scene(mission, player.rig)
	print("mission %s" % String(mission.get("id", "")))
	var hm: Node3D = player.rig.get("model")
	var om: Node3D = dir.other_rig.get("model")
	print("hero model=%s  other model=%s" % [
		hm.name if hm != null else "?", om.name if om != null else "?"])

	var t0 := Time.get_ticks_msec()
	var last_line := -1
	var last_gesture := ""
	while (Time.get_ticks_msec() - t0) / 1000.0 < SECONDS and dir.active:
		await process_frame
		if dir.other_rig == null:
			continue
		var line := int(dir._index)
		var g_hero := String(player.rig.get("_gesture"))
		var g_other := String(dir.other_rig.get("_gesture"))
		# Only report when the line or a gesture changes, and after the blend has
		# had ~0.7 s to come up: sampled on the change frame the arms are still
		# hanging, which reads as "no gesture at all".
		if line == last_line and g_hero == last_gesture and g_other == last_gesture:
			continue
		if float(dir.get("_line_time") if dir.get("_line_time") != null else 0.0) < 0.7:
			continue
		last_line = line
		last_gesture = g_hero
		print("--- line %d  who=%s  |  hero gesture=%s  other gesture=%s" % [
			line, String(dir._lines[line].get("who", "")) if line < dir._lines.size() else "?",
			g_hero, g_other])
		_report("hero", player.rig)
		_report("other", dir.other_rig)
	quit()


func _report(tag: String, rig: Node3D) -> void:
	var blend := float(rig.get("_arm_blend"))
	var geo: Dictionary = rig.get("arm_geo")
	var skel: Skeleton3D = rig.get("skel")
	for side in ["l", "r"]:
		if not geo.has(side):
			continue
		var g: Dictionary = geo[side]
		var root: Vector3 = g["root"]
		var ua := float(g["ua"])
		var la := float(g["la"])
		var sh_idx := skel.find_bone(rig.call("model_bone", "upperarm_" + side))
		var el_idx := skel.find_bone(rig.call("model_bone", "lowerarm_" + side))
		var wr_idx := skel.find_bone(rig.call("model_bone", "hand_" + side))
		if sh_idx < 0 or el_idx < 0 or wr_idx < 0:
			continue
		var sh: Vector3 = skel.get_bone_global_pose(sh_idx).origin
		var el: Vector3 = skel.get_bone_global_pose(el_idx).origin
		var wr: Vector3 = skel.get_bone_global_pose(wr_idx).origin
		# Interior elbow angle: 180 deg means the arm is locked straight.
		var a := (sh - el).normalized()
		var b := (wr - el).normalized()
		var elbow := rad_to_deg(a.angle_to(b))
		# Where the wrist sits relative to the shoulder, in the rig's own axes:
		# +x is out to the character's left, +z is in front.
		var rel := wr - sh
		print("  %-5s %s  blend=%.2f  arm=%.2f m  wrist rel shoulder=(%+.2f %+.2f %+.2f)  reach=%.2f/%.2f  elbow=%.0f deg" % [
			tag, side, blend, ua + la, rel.x, rel.y, rel.z, rel.length(), ua + la, elbow])