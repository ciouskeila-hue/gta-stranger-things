extends SceneTree
## Each species rendered alone, close (6 m), under the town's exact lighting,
## into a 4x3 contact sheet. This is the condition the town frame shows the
## defect in: near camera, shipping environment.

const MIX := [
	["pine_tall", 13.0], ["fir_medium", 9.0], ["pine_sapling", 3.2],
	["fir_sapling", 2.4], ["oak_large", 11.0], ["oak_medium", 7.5],
	["oak_young", 4.0], ["elm_medium", 8.0], ["shrub_bush", 1.6],
	["shrub_small", 1.2], ["shrub_groundcover", 0.7], ["stump", 0.9],
]

var _vp: SubViewport
var _cam: Camera3D
var _holder: Node3D


func _initialize() -> void:
	_vp = SubViewport.new()
	_vp.size = Vector2i(480, 360)
	_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_vp.own_world_3d = true
	get_root().add_child(_vp)
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_SKY
	var sky := Sky.new()
	var mat := ProceduralSkyMaterial.new()
	mat.sky_top_color = Color(0.26, 0.42, 0.65)
	mat.sky_horizon_color = Color(0.60, 0.70, 0.78)
	mat.ground_bottom_color = Color(0.22, 0.26, 0.20)
	mat.ground_horizon_color = Color(0.46, 0.50, 0.46)
	mat.sky_energy_multiplier = 0.55
	sky.sky_material = mat
	e.sky = sky
	e.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	e.ambient_light_energy = 0.62
	e.tonemap_mode = Environment.TONE_MAPPER_ACES
	e.tonemap_exposure = 0.82
	env.environment = e
	_vp.add_child(env)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-52, 38, 0)
	sun.light_energy = 1.32
	_vp.add_child(sun)
	_cam = Camera3D.new()
	_cam.fov = 50.0
	_cam.far = 4000.0
	_vp.add_child(_cam)
	_cam.current = true
	_holder = Node3D.new()
	_vp.add_child(_holder)

	var wb: Node3D = (load("res://scripts/world_builder.gd") as GDScript).new()
	var sheet := Image.create(480 * 4, 360 * 3, false, Image.FORMAT_RGBA8)
	for i in MIX.size():
		var nm: String = MIX[i][0]
		var h: float = float(MIX[i][1])
		var mesh: Mesh = wb.call("_flatten_scene",
				load("res://assets/trees/%s.glb" % nm))
		var mi := MeshInstance3D.new()
		mi.mesh = mesh
		mi.scale = Vector3.ONE * h
		_holder.add_child(mi)
		# Frame the tree from 6 m, eye height 60% up the tree.
		var eye_y: float = h * 0.55
		_cam.global_position = Vector3(0.0, eye_y, 6.0)
		_cam.look_at(Vector3(0.0, h * 0.5, 0.0), Vector3.UP)
		for k in 6:
			await process_frame
		await RenderingServer.frame_post_draw
		var img: Image = _vp.get_texture().get_image()
		img.convert(Image.FORMAT_RGBA8)
		var cx := (i % 4) * 480
		var cy := (i / 4) * 360
		sheet.blit_rect(img, Rect2i(0, 0, 480, 360), Vector2i(cx, cy))
		mi.queue_free()
		for k in 2:
			await process_frame
	sheet.save_png(ProjectSettings.globalize_path(
			"res://shots/trees/species_close_grid.png"))
	print("SAVED grid order: %s" % ", ".join(MIX.map(func(m): return m[0])))
	print("DONE")
	quit(0)