extends SceneTree
## Runs the REAL m02 story scene and photographs it, so the captures can be
## judged by looking rather than by scoring.
##
## Everything up to here was measured: retarget rest invariance, jerk-free
## playback, hand travel, the selector's fit. All of that can be true while the
## picture in front of the player is a character standing in a T-pose, because
## none of it observes the frame the player actually sees. This probe does: it
## launches the game, triggers the scene that the user reports problems in, and
## writes PNGs at intervals through the line.
##
##   & $g --path <proj> -s probe_bvh_cutscene_render.gd      (WINDOWED)

const SAVE_REL := "user://season1.json"
const BACKUP_REL := "user://probe_bvh_backup.json"
const OUT_DIR := "res://shots/bvh_cutscene"
const CW := 960
const CH := 540
## Frames between shots. At 60 fps the story line runs a couple of seconds per
## still, which is enough to see the body mid-gesture rather than only at rest.
const STEP := 36
const N_SHOTS := 8

## THE ENTRY POINT IS `_initialize`, NOT `_process`.
##
## `_process` in a SceneTree script is `MainLoop._process`, whose return value
## means "quit now". Returning true there terminates the loop the instant the
## function yields, so a coroutine that awaits a frame never gets past its first
## await: the probe loaded the world, printed it, and exited without taking a
## single picture. `_initialize` keeps the loop running and `await
## process_frame` works normally inside it — the same shape probe_ots_render.gd
## uses.
func _initialize() -> void:
	if FileAccess.file_exists(SAVE_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(SAVE_REL),
			ProjectSettings.globalize_path(BACKUP_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(SAVE_REL))
	var out := ProjectSettings.globalize_path(OUT_DIR)
	DirAccess.make_dir_recursive_absolute(out)

	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	for i in 40:
		await process_frame
	root.size = Vector2i(CW, CH)
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_DISABLED)
	Engine.max_fps = 0
	for i in 30:
		await process_frame

	var story: Story = main.get("story") as Story
	var player: Player = main.get("player") as Player
	var dir: Director = main.get("director") as Director
	var cam: Camera3D = main.get("camera") as Camera3D
	if story == null or player == null or dir == null:
		print("FAIL: main.tscn did not expose story/player/director")
		_restore()
		quit(1)
		return

	var mission := {}
	for m in story.available():
		if String((m as Dictionary).get("id", "")) == "m02":
			mission = m
	if mission.is_empty():
		print("FAIL: m02 not in story.available()")
		_restore()
		quit(1)
		return

	var marker: Vector3 = story.marker_world(mission)
	player.global_position = marker + Vector3(0, 0.3, 14.6)
	player.rig.global_position = player.global_position
	for i in 3:
		await process_frame
	dir.run_scene(mission, player.rig)
	for i in 25:
		await process_frame

	print("story scene running: ", dir.other_rig != null)

	# Frame from a three-quarter view of whoever the director is trailing, rather
	# than from the director's own camera. The director's shot is a tight OTS that
	# shows one shoulder and a face; the thing being audited here is the WHOLE
	# BODY, and a tight shot cannot show whether the hands are at the hips.
	var hero: Node3D = player.rig
	var other: Node3D = dir.other_rig
	for k in N_SHOTS:
		for i in STEP:
			await process_frame
		var who := hero
		var watch := other
		var hp: Vector3 = who.call("head_position")
		var wp: Vector3 = watch.call("head_position") if watch != null else hp
		var axis := wp - hp
		axis.y = 0.0
		if axis.length() < 0.01:
			axis = Vector3(0, 0, 1)
		axis = axis.normalized()
		var side := Vector3(-axis.z, 0, axis.x)
		# Behind the subject's shoulder, off to the side, at chest height: this is
		# the standard "read the body" angle.
		cam.fov = 40.0
		cam.global_position = hp - axis * 1.9 + side * 1.5 + Vector3(0, 0.16, 0)
		cam.look_at(Vector3(hp.x, hp.y - 0.32, hp.z), Vector3.UP)
		cam.set_meta("locked", true)
		for j in 3:
			await RenderingServer.frame_post_draw
		var tex := root.get_texture()
		if tex == null:
			print("no viewport texture")
			break
		var img := tex.get_image()
		if img == null or img.is_empty():
			print("empty frame")
			break
		if img.get_format() != Image.FORMAT_RGB8:
			img.convert(Image.FORMAT_RGB8)
		img.save_png(OUT_DIR.path_join("shot_%02d.png" % k))
		# Print the numbers alongside the picture, so a still that looks wrong can
		# be traced to a cause without re-running.
		var line := "shot %d  bvh_hero=%s  bvh_other=%s" % [
			k, str(hero.call("bvh_playing")), str(watch.call("bvh_playing") if watch != null else false)]
		if watch != null:
			line += "  other_progress=%.2f" % float(watch.call("bvh_progress"))
		print(line)
	_restore()
	quit(0)


func _restore() -> void:
	if FileAccess.file_exists(BACKUP_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(BACKUP_REL),
			ProjectSettings.globalize_path(SAVE_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(BACKUP_REL))