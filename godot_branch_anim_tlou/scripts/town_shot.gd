extends SceneTree
## Town screenshots: overhead (does the town read as the APK drawing?) and two
## street-level views (do the buildings look like buildings from the ground?).
##
## Run windowed — Vulkan is needed for these to render; --headless draws nothing.

const SAVE := "user://season1.json"
const OUT := "res://shots"

var _main: Node3D
var _had := false
var _saved := ""
var _cam: Camera3D
var _we: WorldEnvironment = null


func _initialize() -> void:
	_had = FileAccess.file_exists(SAVE)
	if _had:
		_saved = FileAccess.get_file_as_string(SAVE)
	get_root().tree_exiting.connect(_restore)
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))

	_main = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(_main)
	for i in 90:
		await process_frame

	# The gameplay fog (density 0.0016) is tuned for a 100 m street view; at the
	# 600 m overhead it washes the whole town to white. Drop it for the shots and
	# restore on exit so the game itself is untouched.
	var we: WorldEnvironment = _main.get("env_node") as WorldEnvironment
	if we and we.environment:
		we.environment.fog_enabled = false
		_we = we

	var player: Player = _main.get("player") as Player
	# The player's own camera drives the HUD and the director, so shots come from
	# a separate camera and the player's is parked far away from the shots.
	var pcam: Camera3D = _main.get("camera") as Camera3D
	if pcam:
		pcam.current = false
	_cam = Camera3D.new()
	_cam.far = 4000.0
	_cam.fov = 55.0
	get_root().add_child(_cam)
	_cam.current = true

	# 1) overhead: the whole town, straight down, matching the art's own framing
	await _overhead()
	# 2) street level: downtown blocks
	await _street(Vector3(-40, 1.7, -10), Vector3(0, 6, 30), "street_downtown")
	# 3) street level: the residential west side
	await _street(Vector3(-150, 1.7, 60), Vector3(-110, 5, 10), "street_west")
	# 4) a single building close-up, to judge wall texture
	await _closeup()

	_restore()
	quit()


func _overhead() -> void:
	var wb: WorldBuilder = _main.get("builder") as WorldBuilder
	var h := maxf(wb.world_w, wb.world_d) * 0.62
	_cam.projection = Camera3D.PROJECTION_ORTHOGONAL
	_cam.size = maxf(wb.world_w, wb.world_d)
	_cam.global_position = Vector3(0, h, 0.01)
	_cam.look_at(Vector3(0, 0, 0), Vector3(0, 0, -1))
	for i in 8:
		await process_frame
	_shot("town_overhead")
	# a closer overhead on downtown so building detail is legible
	_cam.size = 220.0
	_cam.global_position = Vector3(-30, h, 10)
	_cam.look_at(Vector3(-30, 0, 10), Vector3(0, 0, -1))
	for i in 6:
		await process_frame
	_shot("town_overhead_downtown")


func _street(eye: Vector3, look: Vector3, tag: String) -> void:
	_cam.projection = Camera3D.PROJECTION_PERSPECTIVE
	_cam.fov = 62.0
	_cam.global_position = eye
	_cam.look_at(look, Vector3.UP)
	for i in 8:
		await process_frame
	_shot(tag)


func _closeup() -> void:
	_cam.projection = Camera3D.PROJECTION_PERSPECTIVE
	_cam.fov = 55.0
	_cam.global_position = Vector3(-20, 4.0, 22)
	_cam.look_at(Vector3(-10, 4.0, 10), Vector3.UP)
	for i in 8:
		await process_frame
	_shot("town_closeup")


func _shot(tag: String) -> void:
	var img := get_root().get_texture().get_image()
	img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
	print("shot ", tag, " ", img.get_width(), "x", img.get_height())


func _restore() -> void:
	if _had and _saved != "":
		var f := FileAccess.open(SAVE, FileAccess.WRITE)
		if f:
			f.store_string(_saved)
			f.close()
	elif FileAccess.file_exists(SAVE):
		DirAccess.remove_absolute(ProjectSettings.globalize_path(SAVE))