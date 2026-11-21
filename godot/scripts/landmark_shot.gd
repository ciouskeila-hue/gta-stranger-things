extends SceneTree
## Screenshots of the five hand-placed landmarks (building_placer.LANDMARKS).
##
## Run WINDOWED (no --headless): Vulkan is needed, and the dummy headless
## renderer stores no MultiMesh data at all — a headless run would photograph
## nothing and report every instance at the origin.
##
## Frames: one overhead of the whole town (eyeball the five against the
## existing fabric) and one oblique per landmark, framed from the street side
## its storefront faces.

const SAVE := "user://season1.json"
const BuildingPlacerScript := preload("res://scripts/building_placer.gd")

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
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path("res://shots/landmarks"))

	_main = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(_main)
	for i in 90:
		await process_frame

	# The gameplay fog is tuned for a 100 m street view and would wash the
	# overhead to white. Off for the shots, restored on exit.
	var we: WorldEnvironment = _main.get("env_node") as WorldEnvironment
	if we and we.environment:
		we.environment.fog_enabled = false
		_we = we

	var pcam: Camera3D = _main.get("camera") as Camera3D
	if pcam:
		pcam.current = false
	_cam = Camera3D.new()
	_cam.far = 4000.0
	get_root().add_child(_cam)
	_cam.current = true

	var wb: WorldBuilder = _main.get("builder") as WorldBuilder
	await _overhead(wb)
	await _each(wb)

	_restore()
	quit()


func _overhead(wb: WorldBuilder) -> void:
	var h := maxf(wb.world_w, wb.world_d) * 0.62
	_cam.projection = Camera3D.PROJECTION_ORTHOGONAL
	_cam.size = maxf(wb.world_w, wb.world_d)
	_cam.global_position = Vector3(0, h, 0.01)
	_cam.look_at(Vector3(0, 0, 0), Vector3(0, 0, -1))
	for i in 8:
		await process_frame
	_shot("res://shots/landmarks/town_overhead")


## One oblique per landmark. The camera sits on the side the storefront faces,
## elevated, so both the shopfront and its neighbours are in frame.
func _each(wb: WorldBuilder) -> void:
	_cam.projection = Camera3D.PROJECTION_PERSPECTIVE
	_cam.fov = 55.0
	# Subset of LANDMARKS the caller may ask for, by index; -1 = all.
	for i in BuildingPlacerScript.LANDMARKS.size():
		var lm: Dictionary = BuildingPlacerScript.LANDMARKS[i]
		var ex := float(lm.get("x", 0.0))
		var ey := float(lm.get("y", 0.0))
		var ew := float(lm.get("w", 1.0))
		var ed := float(lm.get("d", 1.0))
		var yaw := deg_to_rad(float(lm.get("yaw", 0.0)))
		var cx := wb.to_scene_x(ex + ew * 0.5)
		var cz := wb.to_scene_z(ey + ed * 0.5)
		# Front direction in SCENE space. A yaw rotation maps the model's local
		# +Z (the storefront) to (sin yaw, 0, cos yaw), and town +y maps to scene
		# +z, so yaw 0 fronts south (+Z), 90 east (+X), 180 north (-Z), 270 west.
		# The camera goes out along it so the shopfront is what it looks at.
		var fwd := Vector3(sin(yaw), 0.0, cos(yaw))
		var span := maxf(ew, ed)
		var eye := Vector3(cx, 0.0, cz) + fwd * (span * 1.9 + 18.0) + Vector3(0, span * 1.1 + 12.0, 0)
		_cam.global_position = eye
		_cam.look_at(Vector3(cx, 3.0, cz), Vector3.UP)
		for k in 8:
			await process_frame
		var tag: String = String(lm.get("file", "")).get_basename()
		_shot("res://shots/landmarks/" + tag)


func _shot(path: String) -> void:
	var img := get_root().get_texture().get_image()
	img.save_png(ProjectSettings.globalize_path(path + ".png"))
	print("shot ", path, " ", img.get_width(), "x", img.get_height())


func _restore() -> void:
	if _had and _saved != "":
		var f := FileAccess.open(SAVE, FileAccess.WRITE)
		if f:
			f.store_string(_saved)
			f.close()
	elif FileAccess.file_exists(SAVE):
		DirAccess.remove_absolute(ProjectSettings.globalize_path(SAVE))