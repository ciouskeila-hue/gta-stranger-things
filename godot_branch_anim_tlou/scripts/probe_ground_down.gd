extends SceneTree
## Does the ground shader itself draw dark patches? Look straight DOWN at it.
##
## Every material term has already been switched off in probe_ground_blobs.gd and
## the streaks on the street frames survived; every one of those frames also had
## the forest, the car and the sky in it, so "the ground is blotchy" was never
## actually isolated. This looks straight down from 4 m at a road, with the HUD off,
## fog off, and the sky replaced by a flat colour, and renders the full shader,
## then each term alone. What is left in the frame is only the ground.
##
## Run windowed (Vulkan).

const OUT := "res://shots/blobs"
const POS := Vector3(-91.0, 4.0, -107.0)


func _stats(img: Image) -> String:
	var vals := PackedFloat32Array()
	for y in range(200, 900, 8):
		var acc := 0.0
		var n := 0
		for x in range(200, 1700, 8):
			var c := img.get_pixel(x, y)
			acc += c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
			n += 1
		vals.append(acc / float(max(n, 1)))
	var m := 0.0
	for v in vals:
		m += v
	m /= float(max(vals.size(), 1))
	var s := 0.0
	for v in vals:
		s += (v - m) * (v - m)
	return "mean %.3f  rowSd %.4f" % [m, sqrt(s / float(max(vals.size(), 1)))]


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	for i in 70:
		await process_frame

	var hud := main.get("hud") as CanvasLayer
	if hud:
		hud.visible = false
	var p: Player = main.get("player") as Player
	p.global_position = Vector3(POS.x, 0.2, POS.z)
	if p.rig:
		p.rig.global_position = p.global_position
		p.rig.visible = false
	# Straight down.
	p.pitch = -PI * 0.5 + 0.01
	p.yaw = 0.0
	p.snap_camera()
	var cam: Camera3D = main.camera
	cam.global_position = POS
	cam.rotation_degrees = Vector3(-90.0, 0.0, 0.0)

	var we: WorldEnvironment = main.get("env_node") as WorldEnvironment
	var env := we.environment
	env.fog_enabled = false
	var sky_bg := Environment.BG_COLOR
	var sky_col := env.background_color
	env.background_mode = sky_bg
	env.background_color = Color(0.22, 0.24, 0.26)

	var ground: MeshInstance3D = main.find_child("Ground", true, false) as MeshInstance3D
	var mat := ground.material_override as ShaderMaterial
	await _snap("D0_full")

	for kv in [["detail_strength", 0.0], ["micro_albedo", 0.0],
			["micro_bump_depth", 0.0], ["normal_strength", 0.0],
			["spec_amount", 0.0]]:
		var v := mat.duplicate() as ShaderMaterial
		v.set_shader_parameter(String(kv[0]), float(kv[1]))
		ground.material_override = v
		await _snap("D_" + String(kv[0]))

	var z := mat.duplicate() as ShaderMaterial
	z.set_shader_parameter("use_zone", false)
	ground.material_override = z
	await _snap("Z_atlas_path")

	ground.material_override = mat
	env.background_mode = Environment.BG_SKY
	env.background_color = sky_col
	quit(0)


func _snap(tag: String) -> void:
	for i in 8:
		await process_frame
	await RenderingServer.frame_post_draw
	var img: Image = root.get_texture().get_image()
	img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
	print("%-22s %s" % [tag, _stats(img)])