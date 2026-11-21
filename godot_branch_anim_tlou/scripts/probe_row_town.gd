extends SceneTree
## Every forest species under the town's EXACT environment (same sky, sun angle,
## ambient 0.62, exposure 0.82, fog), each at its nominal height, in a row.
## This is the shipping lighting the town frames were taken in - the row probe's
## brighter setup hid the defect.
##
## Output: shots/trees/species_row_town.png  (plus a stacked 2x6 grid at
## three distances so a species can be judged at range as well as near)

const MIX := [
	["pine_tall", 13.0], ["fir_medium", 9.0], ["pine_sapling", 3.2],
	["fir_sapling", 2.4], ["oak_large", 11.0], ["oak_medium", 7.5],
	["oak_young", 4.0], ["elm_medium", 8.0], ["shrub_bush", 1.6],
	["shrub_small", 1.2], ["shrub_groundcover", 0.7], ["stump", 0.9],
]

var _vp: SubViewport
var _cam: Camera3D


func _initialize() -> void:
	_vp = SubViewport.new()
	_vp.size = Vector2i(1920, 1080)
	_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_vp.own_world_3d = true
	get_root().add_child(_vp)

	# Exactly _setup_environment() in main.gd.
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
	var cloud_path := "res://assets/world/sky_clouds.png"
	if ResourceLoader.exists(cloud_path):
		mat.sky_cover = load(cloud_path)
		mat.sky_cover_modulate = Color(0.93, 0.95, 0.98, 1.0)
	sky.sky_material = mat
	e.sky = sky
	e.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	e.ambient_light_energy = 0.62
	e.tonemap_mode = Environment.TONE_MAPPER_ACES
	e.tonemap_exposure = 0.82
	e.fog_enabled = true
	e.fog_light_color = Color(0.66, 0.73, 0.77)
	e.fog_density = 0.0016
	e.fog_sky_affect = 0.35
	env.environment = e
	_vp.add_child(env)

	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-52, 38, 0)
	sun.light_energy = 1.32
	sun.shadow_enabled = true
	_vp.add_child(sun)

	var ground := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(400, 400)
	ground.mesh = pm
	var gm := StandardMaterial3D.new()
	gm.albedo_color = Color(0.30, 0.40, 0.20)
	gm.roughness = 1.0
	ground.material_override = gm
	_vp.add_child(ground)

	_cam = Camera3D.new()
	_cam.fov = 50.0
	_cam.far = 4000.0
	_vp.add_child(_cam)
	_cam.current = true

	var wb: Node3D = (load("res://scripts/world_builder.gd") as GDScript).new()
	var n := MIX.size()
	var spacing := 11.0
	var half := (n - 1) * spacing * 0.5
	for i in n:
		var nm: String = MIX[i][0]
		var h: float = float(MIX[i][1])
		var ps: PackedScene = load("res://assets/trees/%s.glb" % nm)
		var mesh: Mesh = wb.call("_flatten_scene", ps)
		var mi := MeshInstance3D.new()
		mi.mesh = mesh
		mi.scale = Vector3.ONE * h
		mi.position = Vector3(-half + i * spacing, 0.0, 0.0)
		_vp.add_child(mi)

	for dist in [70.0, 160.0]:
		var aspect := 1920.0 / 1080.0
		var hh := atan(tan(deg_to_rad(_cam.fov * 0.5)) * aspect)
		var want := (n - 1) * spacing + 10.0
		# Pull back enough to fit the row, or stand at `dist` if it still fits.
		var fit := want * 0.5 / tan(hh) * 1.05
		var d: float = maxf(fit, dist)
		var target := Vector3(0.0, 4.0, 0.0)
		_cam.global_position = target + Vector3(0.0, 3.0, d)
		_cam.look_at(target, Vector3.UP)
		for i in 8:
			await process_frame
		await RenderingServer.frame_post_draw
		_vp.get_texture().get_image().save_png(ProjectSettings.globalize_path(
				"res://shots/trees/species_row_town_%d.png" % int(d)))
		print("SAVED row at %.0f m" % d)
	print("DONE")
	quit(0)