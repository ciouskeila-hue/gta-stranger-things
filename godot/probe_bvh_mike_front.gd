extends SceneTree
## Photographs Mike's upper body from the FRONT during the m02 cutscene, so
## whether his arms are behind his back is an objective visual fact, not a
## reading from a high three-quarter angle.

const SAVE_REL := "user://season1.json"
const BACKUP_REL := "user://probe_bvh_backup.json"
const OUT_DIR := "res://shots/bvh_cutscene"
const CW := 960
const CH := 540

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

	var mission: Dictionary = {}
	for m in story.available():
		if String((m as Dictionary).get("id", "")) == "m02":
			mission = m
	var marker: Vector3 = story.marker_world(mission)
	player.global_position = marker + Vector3(0, 0.3, 14.6)
	player.rig.global_position = player.global_position
	for i in 3:
		await process_frame
	dir.run_scene(mission, player.rig)
	for i in 40:
		await process_frame

	var hero: Node3D = player.rig
	for k in 4:
		for i in 50:
			await process_frame
		# Camera placed DIRECTLY IN FRONT OF MIKE, pointing at his chest.
		var hp: Vector3 = hero.call("head_position")
		var fwd: Vector3 = -hero.global_transform.basis.z.normalized()
		cam.fov = 34.0
		cam.global_position = hp + fwd * 2.2 + Vector3(0, -0.05, 0)
		cam.look_at(Vector3(hp.x, hp.y - 0.28, hp.z), Vector3.UP)
		cam.set_meta("locked", true)
		for j in 3:
			await RenderingServer.frame_post_draw
		var tex := root.get_texture()
		var img := tex.get_image()
		if img.get_format() != Image.FORMAT_RGB8:
			img.convert(Image.FORMAT_RGB8)
		img.save_png(OUT_DIR.path_join("mike_front_%02d.png" % k))
		print("wrote mike_front_%02d.png  hero_bvh=%s  prog=%.2f" % [
			k, str(hero.call("bvh_playing")), float(hero.call("bvh_progress"))])

	_restore()
	quit(0)

func _restore() -> void:
	if FileAccess.file_exists(BACKUP_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(BACKUP_REL),
			ProjectSettings.globalize_path(SAVE_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(BACKUP_REL))