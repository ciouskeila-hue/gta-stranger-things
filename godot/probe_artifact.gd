extends SceneTree
## Isolates the wedge in the over-the-shoulder shot by turning suspects off and
## rendering the same frame again.
##
## In the captured GIF, a hard-edged dark band crosses the whole picture at an
## angle, and a grey fan sits on top of the speaker's torso. The band's edge is
## perfectly straight, so it is an object or a shadow with a planar boundary, not
## a mesh failure on the character. Renders: as-is / no shadows / no props /
## nothing but the two rigs — and the answer is whichever version is clean.
##
##   & $g --path <proj> -s probe_artifact.gd      (WINDOWED)

const SAVE_REL := "user://season1.json"
const BACKUP_REL := "user://probe_art_backup.json"
const OUT := "res://shots/artifact"
const CW := 640
const CH := 360


func _initialize() -> void:
	if FileAccess.file_exists(SAVE_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(SAVE_REL),
			ProjectSettings.globalize_path(BACKUP_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(SAVE_REL))
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))

	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	for i in 60:
		await process_frame
	get_root().size = Vector2i(CW, CH)
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
	Engine.max_fps = 0
	for i in 40:
		await process_frame

	var story: Story = main.get("story") as Story
	var player: Player = main.get("player") as Player
	var dir: Director = main.get("director") as Director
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
	# Get past the wide into the first over-the-shoulder.
	while dir.active and String(dir._shot_kind) == "wide":
		await process_frame
	for i in 14:
		await process_frame
	print("shot=%s  line=%d  who=%s" % [String(dir._shot_kind), int(dir._index),
		String(dir._lines[int(dir._index)].get("who", ""))])

	await _shot("a_asis.png")
	# Shadows.
	var shadows: Array = []
	for n in _all(main):
		if n is Light3D and (n as Light3D).shadow_enabled:
			shadows.append(n)
			(n as Light3D).shadow_enabled = false
	print("lights with shadows: %d" % shadows.size())
	await _shot("b_noshadow.png")

	# Props / scenery: everything under the world root except the two rigs.
	var hidden: Array = []
	for n in _all(main):
		var n3 := n as Node3D
		if n3 == null or not n3.visible:
			continue
		var nm := String(n3.name).to_lower()
		if nm.contains("prop") or nm.contains("mesh") or nm.contains("scenery") \
				or nm.contains("decal"):
			hidden.append(n3)
			n3.visible = false
	print("hidden nodes: %d  (%s)" % [hidden.size(), _names(hidden)])
	await _shot("c_noprops.png")

	# Put the props back, then narrow to the two people: the fan-shaped sheet is
	# attached to one of them, and turning each body off says which.
	for n3 in hidden:
		(n3 as Node3D).visible = true
	var hero_model: Node3D = player.rig.get("model")
	var other_model: Node3D = dir.other_rig.get("model")
	var hero_skin: Node3D = player.rig.get("skel")
	var other_skin: Node3D = dir.other_rig.get("skel")
	print("hero skin children=%d  other skin children=%d" % [
		hero_skin.get_child_count() if hero_skin != null else -1,
		other_skin.get_child_count() if other_skin != null else -1])
	print("hero rig children: %s" % _names(player.rig.get_children()))
	print("other rig children: %s" % _names(dir.other_rig.get_children()))
	print("other model children: %s" % _names(other_model.get_children()))
	print("player rig blend=%.2f speaking=%s  | other blend=%.2f speaking=%s" % [
		float(player.rig.get("_arm_blend")), str(player.rig.get("_speaking")),
		float(dir.other_rig.get("_arm_blend")), str(dir.other_rig.get("_speaking"))])

	if other_model != null:
		other_model.visible = false
		await _shot("d_no_other.png")
		other_model.visible = true
	if hero_model != null:
		hero_model.visible = false
		await _shot("e_no_hero.png")
		hero_model.visible = true

	# Settle. If the T-pose is a transient right after a cut it is gone by now;
	# if this is still a scarecrow, the arm solve is not reaching the rendered
	# skeleton at all and no amount of waiting will fix it.
	for i in 90:
		await process_frame
	print("after 90 frames: hero blend=%.2f  other blend=%.2f  shot=%s" % [
		float(player.rig.get("_arm_blend")), float(dir.other_rig.get("_arm_blend")),
		String(dir._shot_kind)])
	await _shot("f_settled.png")

	# Who else is in the scene wearing a skeleton? A second white figure at the
	# right edge of every OTS frame has to be a node, and these are its candidates.
	var skins: Array = []
	for n in _all(main):
		if n is Skeleton3D:
			skins.append(n)
	print("Skeleton3D nodes: %d" % skins.size())
	for s in skins:
		var s3 := s as Skeleton3D
		var owner3 := s3.get_parent()
		print("  skeleton %s under %s  visible=%s  bones=%d  global=%s" % [
			String(s3.name), String(owner3.name) if owner3 else "?",
			str(s3.is_visible_in_tree()), s3.get_bone_count(),
			str(s3.global_position)])

	_restore()
	quit()


func _shot(name: String) -> void:
	for i in 3:
		await RenderingServer.frame_post_draw
	var tex := get_root().get_texture()
	if tex == null:
		print("no texture")
		return
	var img := tex.get_image()
	if img == null or img.is_empty():
		print("empty")
		return
	img.save_png(OUT.path_join(name))
	print("wrote %s" % name)


func _all(n: Node) -> Array:
	var out: Array = [n]
	for c in n.get_children():
		out.append_array(_all(c))
	return out


func _names(a: Array) -> String:
	var s := ""
	for n in a:
		s += String((n as Node).name) + " "
	return s.substr(0, 200)


func _restore() -> void:
	if FileAccess.file_exists(BACKUP_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(BACKUP_REL),
			ProjectSettings.globalize_path(SAVE_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(BACKUP_REL))