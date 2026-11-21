extends SceneTree

const OUT_DIR := "res://shots/gta_overhaul"

func _initialize() -> void:
	var out := ProjectSettings.globalize_path(OUT_DIR)
	DirAccess.make_dir_recursive_absolute(out)

	var vp := SubViewport.new()
	vp.size = Vector2i(1280, 720)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)

	var env_node := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_SKY
	var sky := Sky.new()
	var psky := ProceduralSkyMaterial.new()
	psky.sky_top_color = Color(0.26, 0.42, 0.65)
	psky.sky_horizon_color = Color(0.60, 0.70, 0.78)
	sky.sky_material = psky
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_color = Color(0.7, 0.72, 0.78)
	env.ambient_light_energy = 1.2
	env_node.environment = env
	vp.add_child(env_node)

	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-45, 35, 0)
	sun.light_energy = 1.3
	vp.add_child(sun)

	# Build street ground
	var street := MeshInstance3D.new()
	var plane := PlaneMesh.new()
	plane.size = Vector2(80, 80)
	street.mesh = plane
	var smat := StandardMaterial3D.new()
	smat.albedo_color = Color(0.22, 0.22, 0.24)
	smat.roughness = 0.8
	street.material_override = smat
	vp.add_child(street)

	var cam := Camera3D.new()
	cam.fov = 55.0
	cam.current = true
	vp.add_child(cam)

	var rig_script = load("res://scripts/rig.gd") as GDScript

	# -------------------------------------------------------------------------
	# 1. Mike: GTA 6 Natural Arm Stance & Close Follow OTS Camera
	# -------------------------------------------------------------------------
	var mike_rig = rig_script.new()
	mike_rig.build("mike")
	vp.add_child(mike_rig)
	mike_rig.position = Vector3(0, 0, 0)
	mike_rig.rotation.y = PI

	cam.position = Vector3(0.38, 1.28, 1.75)
	cam.look_at_from_position(Vector3(0.38, 1.28, 1.75), Vector3(0.05, 1.22, 0.0), Vector3.UP)

	for i in 12:
		mike_rig.animate(0.016, 0.0, false)
		await process_frame
	var img1 = vp.get_texture().get_image()
	img1.save_png(out.path_join("01_gta6_close_ots_natural_arms.png"))
	print("Captured 01_gta6_close_ots_natural_arms.png")

	# -------------------------------------------------------------------------
	# 2. Mike: GTA Running Locomotion with Natural Arm Swing
	# -------------------------------------------------------------------------
	for i in 25:
		mike_rig.animate(0.016, 4.2, false)
		await process_frame
	var img2 = vp.get_texture().get_image()
	img2.save_png(out.path_join("02_gta_running_natural_arm_swing.png"))
	print("Captured 02_gta_running_natural_arm_swing.png")

	# -------------------------------------------------------------------------
	# 3. Sweat Simulation & Mud Splatter
	# -------------------------------------------------------------------------
	mike_rig.sweat_amount = 0.85
	mike_rig.mud_amount = 0.90
	mike_rig.call("_update_sweat_and_mud", 0.016, 4.2)
	for i in 8:
		await process_frame
	var img3 = vp.get_texture().get_image()
	img3.save_png(out.path_join("03_sweat_and_mud_splatter.png"))
	print("Captured 03_sweat_and_mud_splatter.png")

	# -------------------------------------------------------------------------
	# 4. Jump into Water Pond for Mud/Sweat Cleansing
	# -------------------------------------------------------------------------
	mike_rig.in_water = true
	for i in 20:
		mike_rig.call("_update_sweat_and_mud", 0.05, 0.0)
		await process_frame
	var img4 = vp.get_texture().get_image()
	img4.save_png(out.path_join("04_water_wash_clean_mud.png"))
	print("Captured 04_water_wash_clean_mud.png")

	mike_rig.visible = false

	# -------------------------------------------------------------------------
	# 5. Nancy Wheeler: Boutique Fitting Room, Mirror Reflection & JK Sailor Uniform
	# -------------------------------------------------------------------------
	var nancy_rig = rig_script.new()
	nancy_rig.build("nancy")
	vp.add_child(nancy_rig)

	var boutique_script = load("res://scripts/boutique_shop.gd") as GDScript
	var boutique = boutique_script.new()
	vp.add_child(boutique)
	boutique.position = Vector3(0, 0, 0)

	nancy_rig.position = Vector3(-0.25, 0, -0.15)
	nancy_rig.rotation.y = deg_to_rad(150.0)

	cam.position = Vector3(0.55, 1.32, 1.25)
	cam.look_at_from_position(Vector3(0.55, 1.32, 1.25), Vector3(-0.15, 1.20, -1.0), Vector3.UP)

	nancy_rig.equip_outfit("jk_sailor", "female")
	for i in 15:
		boutique.update_mirror(cam, nancy_rig)
		nancy_rig.animate(0.016, 0.0, false)
		await process_frame
	var img5 = vp.get_texture().get_image()
	img5.save_png(out.path_join("05_boutique_jk_sailor_mirror_reflection.png"))
	print("Captured 05_boutique_jk_sailor_mirror_reflection.png")

	# -------------------------------------------------------------------------
	# 6. Nancy Wheeler: Boutique White Silk Tights Outfit Fitting
	# -------------------------------------------------------------------------
	nancy_rig.equip_outfit("white_tights", "female")
	for i in 15:
		boutique.update_mirror(cam, nancy_rig)
		nancy_rig.animate(0.016, 0.0, false)
		await process_frame
	var img6 = vp.get_texture().get_image()
	img6.save_png(out.path_join("06_boutique_white_tights_outfit.png"))
	print("Captured 06_boutique_white_tights_outfit.png")

	print("ALL OVERHAUL SHOTS CAPTURED SUCCESSFULLY!")
	quit()
