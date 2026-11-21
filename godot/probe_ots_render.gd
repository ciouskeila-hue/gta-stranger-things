extends SceneTree
## Renders candidate over-the-shoulder framings of a REAL pair and writes each as
## a PNG, so the shot can be chosen by looking at it rather than by scoring it.
##
## Scoring kept picking shots that passed its checks and looked wrong — a listener
## whose shoulder filled two-thirds of the frame counts as "anchor at the frame
## edge" by any purely geometric test. What separates a usable OTS from that is
## how much of the frame the foreground body covers, which is a judgement about
## the picture, not a number about the camera.
##
##   & $g --path <proj> -s probe_ots_render.gd      (WINDOWED — needs the viewport)

const SAVE_REL := "user://season1.json"
const BACKUP_REL := "user://probe_render_backup.json"
const OUT_DIR := "res://shots/ots_candidates"
const CW := 640
const CH := 360

## back, out, fov, lens height above the ANCHOR's head
const CANDS := [
	[0.55, 1.20, 34.0, 0.10],   # c5 from the previous sweep — the baseline
	[0.55, 1.05, 34.0, 0.10],
	[0.55, 1.35, 34.0, 0.10],
	[0.75, 1.20, 34.0, 0.10],
	[0.40, 1.20, 32.0, 0.10],
	[0.55, 1.20, 38.0, 0.10],
	[0.55, 1.20, 34.0, 0.22],
	[0.65, 1.10, 36.0, 0.16],
]


func _initialize() -> void:
	if FileAccess.file_exists(SAVE_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(SAVE_REL),
			ProjectSettings.globalize_path(BACKUP_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(SAVE_REL))
	var out := ProjectSettings.globalize_path(OUT_DIR)
	DirAccess.make_dir_recursive_absolute(out)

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
	for i in 20:
		await process_frame

	var other: Node3D = dir.other_rig
	if other == null:
		print("no other rig")
		_restore()
		quit()
		return
	var hero_head: Vector3 = player.rig.call("head_position")
	var other_head: Vector3 = other.call("head_position")
	# The scene's own speaker is the one to frame; take whoever `talking` says,
	# and shoot them from behind the other person.
	var hero_talking := bool(dir.talking.get("hero", false))
	var subject: Vector3 = hero_head if hero_talking else other_head
	var anchor: Vector3 = other_head if hero_talking else hero_head
	var axis := subject - anchor
	axis.y = 0.0
	axis = axis.normalized()
	var side := Vector3(-axis.z, 0, axis.x)
	print("subject=%s  anchor=%s  sep=%.2f" % [
		"hero" if hero_talking else "other", "other" if hero_talking else "hero",
		hero_head.distance_to(other_head)])

	var raw := FileAccess.open(OUT_DIR.path_join("cands.rgb"), FileAccess.WRITE)
	var meta: Array = []
	for k in CANDS.size():
		var c: Array = CANDS[k]
		var back := float(c[0])
		var outw := float(c[1])
		var fov := float(c[2])
		var dy := float(c[3])
		# Lens beside and slightly BEHIND the anchor's head, level with the top of
		# it, so the listener reads as a shoulder in the near foreground.
		var want: Vector3 = anchor - axis * back + side * outw
		want.y = anchor.y + dy
		# Same wall avoidance the director uses, so a candidate behind a building
		# cannot be judged on a picture of a brick.
		want = dir.call("_clear_of_walls", Vector3(subject.x, subject.y - 0.14, subject.z),
			want, 1.05)
		cam.fov = fov
		cam.global_position = want
		var look := Vector3(subject.x, subject.y - 0.14, subject.z)
		cam.look_at(look, Vector3.UP)
		cam.set_meta("locked", true)
		# Two frames: the first lets the render thread pick up the new transform.
		for i in 3:
			await RenderingServer.frame_post_draw
		var tex := get_root().get_texture()
		if tex == null:
			print("no viewport texture")
			break
		var img := tex.get_image()
		if img == null or img.is_empty():
			print("empty frame")
			break
		if img.get_format() != Image.FORMAT_RGB8:
			img.convert(Image.FORMAT_RGB8)
		raw.store_buffer(img.get_data())
		var name := "c%d_%s.png" % [k, str(c).replace("[", "").replace("]", "").replace(", ", "_")]
		img.save_png(OUT_DIR.path_join("c%d.png" % k))
		meta.append({"i": k, "file": "c%d.png" % k, "back": back, "out": outw,
			"fov": fov, "dy": dy, "w": img.get_width(), "h": img.get_height()})
		print("wrote c%d.png  back=%.2f out=%.2f fov=%.0f" % [k, back, outw, fov])
	raw.close()
	var f := FileAccess.open(OUT_DIR.path_join("cands.json"), FileAccess.WRITE)
	f.store_line(JSON.stringify({"w": CW, "h": CH, "count": meta.size(), "cands": meta}))
	f.close()
	_restore()
	quit()


func _restore() -> void:
	if FileAccess.file_exists(BACKUP_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(BACKUP_REL),
			ProjectSettings.globalize_path(SAVE_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(BACKUP_REL))