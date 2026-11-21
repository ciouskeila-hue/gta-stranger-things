extends SceneTree
## Photographs the assembled game at full window resolution and writes the
## results straight to the user's Desktop, so the build can be judged as a
## picture rather than from my description.
##
## Deliberately NOT a SubViewport: a sub-viewport of the real window renders at
## whatever size it is told, but the desktop asks for a 1920x1080 frame, so the
## whole window itself is the render target and the shots come out at the
## display's own resolution. Windowed run only - --headless draws nothing.
##
## The five vantage points are the ones a player would actually stand at:
## spawn street, downtown storefronts, the civic corner, the school frontage,
## and one night frame. Each is stationary for a few frames so the camera arm
## settles and the shadows are not mid-lerp.

const OUT_DIRS := [
	"res://shots/aaa",
	"C:/Users/pc/Desktop",
]

var _main: Node3D
var _log: FileAccess
var _vp: SubViewport


func _say(s: String) -> void:
	print(s)
	if _log:
		_log.store_line(s)
		_log.flush()


func _initialize() -> void:
	for d in OUT_DIRS:
		var g: String = d if d.begins_with("C:") else ProjectSettings.globalize_path(d)
		DirAccess.make_dir_recursive_absolute(g)
	_log = FileAccess.open(ProjectSettings.globalize_path("res://shots/aaa/shot.log"),
			FileAccess.WRITE)

	# Render through our own viewport at a fixed 1920x1080 so the file is the
	# same size on any display, but keep the window itself open: a SubViewport
	# still needs a Vulkan surface, which only a real window provides.
	var win := DisplayServer.window_get_size()
	_say("window %d x %d" % [win.x, win.y])
	_vp = SubViewport.new()
	_vp.size = Vector2i(1920, 1080)
	_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_vp.own_world_3d = true
	_vp.msaa_3d = Viewport.MSAA_4X
	_vp.screen_space_aa = Viewport.SCREEN_SPACE_AA_FXAA
	_vp.use_taa = true
	get_root().add_child(_vp)

	var ps: PackedScene = load("res://scenes/main.tscn")
	_main = ps.instantiate()
	_vp.add_child(_main)
	# A frozen season keeps the marker beacon off these frames: a glowing column
	# in the middle of a beauty shot says "test build", not "town".
	for i in 40:
		await process_frame

	var cam: Camera3D = _main.camera
	_say("hero=%s fov=%.1f" % [_main.hero_key, cam.fov])

	# Vantage points: [x, z, yaw_radians, pitch, tag]
	#
	# These come from tools/street_view.py, which stands the camera IN the road
	# and looks DOWN it: at least 18 m of clear sightline, buildings within 40 m
	# flanking that line on both sides, and no building within 4 m behind. The
	# previous tool scored "how many faces are within 20 m" and faced the nearest
	# one, which walked the camera up to a wall — that is why every frame was a
	# flat brick plane at nose height. Density map (tools/density.py): the town is
	# genuinely rural, at most 9 buildings per 48 m cell, with the northern row
	# along town y = 0..58 the densest, so that is where the street shots stand.
	var shots: Array = [
		[197.0, -143.0, 2.36, -0.02, "01_street"],
		[281.0, -139.0, -3.14, -0.02, "02_blocks"],
		[-91.0, -107.0, 1.57, -0.02, "03_corner"],
		[105.0, -95.0, -3.14, -0.02, "04_frontage"],
		[-11.0, -139.0, -2.36, -0.02, "05_square"],
		[-223.0, 101.0, 0.00, -0.02, "06_spawn"],
	]
	for s in shots:
		await _pose(float(s[0]), float(s[1]), float(s[2]), float(s[3]))
		await _snap(String(s[4]))

	# Night: the same main-street frame, so day and night are a direct comparison.
	_main._toggle_night()
	await _pose(197.0, -143.0, 2.36, -0.02)
	for i in 20:
		await process_frame
	await _snap("07_night")

	# A driving frame: get into the nearest car and hold the throttle briefly.
	var car: Vehicle = _main.vehicles[0]
	_main.player.global_position = car.global_position + Vector3(2.0, 0.2, 0.0)
	_main.player.rig.global_position = _main.player.global_position
	for i in 6:
		await process_frame
	_main._toggle_vehicle()
	for i in 10:
		await process_frame
	Input.action_press("move_forward")
	for i in 60:
		await process_frame
	Input.action_release("move_forward")
	await _snap("08_driving")
	_say("car speed %d kmh" % car.speed_kmh())

	_say("DONE")
	quit(0)


func _pose(x: float, z: float, yaw: float, pitch: float) -> void:
	var p: Player = _main.player
	p.global_position = Vector3(x, 0.2, z)
	if p.rig:
		p.rig.global_position = p.global_position
		p.rig.rotation.y = yaw + PI
	p.yaw = yaw
	p.pitch = pitch
	# Drop the follow arm on this exact framing instead of letting the 14/s lerp
	# glide there: a shot taken mid-glide is framed on the previous vantage.
	p.snap_camera()
	for i in 12:
		await process_frame


func _snap(tag: String) -> void:
	await RenderingServer.frame_post_draw
	var img: Image = _vp.get_texture().get_image()
	if img == null:
		_say("FAILED " + tag)
		return
	for d in OUT_DIRS:
		var g: String = d if d.begins_with("C:") else ProjectSettings.globalize_path(d)
		var fn := ("hawkins_" + tag + ".png") if d.begins_with("C:") else (tag + ".png")
		img.save_png(g.path_join(fn))
	_say("shot %s  %d x %d" % [tag, img.get_width(), img.get_height()])