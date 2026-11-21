extends SceneTree
## One instance of each of the twelve forest species, in a row, through the exact
## material path WorldBuilder uses (_flatten_scene -> _fix_leaf_alpha). Any
## species that still draws a hard-edged box will show up here.
##
## Output: shots/trees/species_row.png

const OUT := "res://shots/trees/species_row.png"
const DIR := "res://assets/trees"
const WB := "res://scripts/world_builder.gd"

const MIX := [
	["pine_tall", 13.0],
	["fir_medium", 9.0],
	["pine_sapling", 3.2],
	["fir_sapling", 2.4],
	["oak_large", 11.0],
	["oak_medium", 7.5],
	["oak_young", 4.0],
	["elm_medium", 8.0],
	["shrub_bush", 1.6],
	["shrub_small", 1.2],
	["shrub_groundcover", 0.7],
	["stump", 0.9],
]

const SPACING := 8.0


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(
			ProjectSettings.globalize_path(OUT).get_base_dir())
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_SKY
	var sky := Sky.new()
	var sm := ProceduralSkyMaterial.new()
	sm.sky_top_color = Color(0.42, 0.55, 0.68)
	sm.sky_horizon_color = Color(0.72, 0.78, 0.80)
	sky.sky_material = sm
	e.sky = sky
	e.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	e.ambient_light_energy = 1.05
	e.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.environment = e
	root.add_child(env)

	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-52, 38, 0)
	sun.light_energy = 1.55
	sun.shadow_enabled = false
	root.add_child(sun)

	# Light ground so the silhouette against the sky is unambiguous.
	var ground := MeshInstance3D.new()
	var pm := PlaneMesh.new()
	pm.size = Vector2(200, 200)
	ground.mesh = pm
	var gm := StandardMaterial3D.new()
	gm.albedo_color = Color(0.32, 0.42, 0.22)
	gm.roughness = 1.0
	ground.material_override = gm
	root.add_child(ground)

	# Instantiated but deliberately NOT added to the tree: WorldBuilder builds
	# the entire town in _ready(), and we only need its mesh helpers.
	var wb_script: GDScript = load(WB)
	var wb: Node3D = wb_script.new()

	var cam := Camera3D.new()
	cam.fov = 38.0
	cam.far = 4000.0
	root.add_child(cam)
	cam.current = true

	var n := MIX.size()
	var half := (n - 1) * SPACING * 0.5
	for i in n:
		var nm: String = MIX[i][0]
		var h: float = float(MIX[i][1])
		var ps: PackedScene = load(DIR.path_join(nm + ".glb"))
		if ps == null:
			print("LOAD FAILED " + nm)
			continue
		var mesh: Mesh = wb.call("_flatten_scene", ps)
		if mesh == null:
			print("FLATTEN FAILED " + nm)
			continue
		var mi := MeshInstance3D.new()
		mi.mesh = mesh
		mi.scale = Vector3.ONE * h
		mi.position = Vector3(-half + i * SPACING, 0.0, 0.0)
		root.add_child(mi)
		# Report the materials actually on the merged mesh.
		var desc := ""
		for si in mesh.get_surface_count():
			var mat := mesh.surface_get_material(si)
			if mat is StandardMaterial3D:
				var s := mat as StandardMaterial3D
				desc += " [%s tr=%d cut=%.2f tex=%s]" % [
					s.resource_name, s.transparency, s.alpha_scissor_threshold,
					s.albedo_texture.resource_path.get_file() if s.albedo_texture else "none"]
		print("%-18s h=%.1f surfaces=%d%s" % [nm, h, mesh.get_surface_count(), desc])

	for i in 6:
		await process_frame

	# Frame the whole row. Godot's fov is VERTICAL, so the horizontal half-angle
	# is atan(tan(fov/2) * aspect) - using fov directly puts the camera at nearly
	# twice the distance and the trees shrink to specks.
	var span: float = (n - 1) * SPACING + 10.0
	var aspect: float = 1920.0 / 1080.0
	var hhalf: float = atan(tan(deg_to_rad(cam.fov * 0.5)) * aspect)
	var target := Vector3(0.0, 5.5, 0.0)
	var dist: float = span * 0.5 / tan(hhalf) * 1.04
	cam.global_position = target + Vector3(0.0, 4.0, dist)
	cam.look_at(target, Vector3.UP)
	for i in 6:
		await process_frame

	var im: Image = root.get_texture().get_image()
	im.save_png(ProjectSettings.globalize_path(OUT))
	print("SAVED " + OUT)
	wb.free()
	print("DONE")
	quit(0)