extends SceneTree
## Is SSAO running at all in this viewport?
##
## probe_ao.gd toggled env.ssao_enabled and measured only a 0.4% pixel change,
## which is indistinguishable from "the effect is not being applied". Two things
## can produce that: the property is not reaching the renderer (a SubViewport
## with its own World3D still uses the same environment, so it should), or the
## effect runs but is invisible at these settings. This pushes it to an absurd
## intensity where it cannot be missed, then reads the setting back, so the
## answer is a fact rather than a guess.
##
## Run windowed (Vulkan).

const OUT := "res://shots/ao"


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(1600, 900)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	vp.add_child(main)
	for i in 50:
		await process_frame

	var hud := main.get("hud") as CanvasLayer
	if hud:
		hud.visible = false
	var p: Player = main.get("player") as Player
	p.global_position = Vector3(-223.0, 0.2, 101.0)
	if p.rig:
		p.rig.global_position = p.global_position
		p.rig.rotation.y = PI
	p.yaw = 0.0
	p.pitch = -0.06
	p.snap_camera()
	for i in 10:
		await process_frame

	var we: WorldEnvironment = main.get("env_node") as WorldEnvironment
	var env := we.environment
	print("env node ok=%s  ssao readback=%s  ssil=%s  radius=%.2f intensity=%.2f"
			% [we != null, env.ssao_enabled, env.ssil_enabled, env.ssao_radius,
			   env.ssao_intensity])

	env.ssao_enabled = true
	env.ssil_enabled = false
	env.ssao_radius = 3.0
	env.ssao_intensity = 8.0
	env.ssao_power = 1.0
	env.ssao_light_affect = 1.0
	env.ssao_detail = 1.0
	print("after set: enabled=%s intensity=%.1f" % [env.ssao_enabled, env.ssao_intensity])
	for i in 12:
		await process_frame
	await RenderingServer.frame_post_draw
	var img: Image = vp.get_texture().get_image()
	img.save_png(ProjectSettings.globalize_path(OUT.path_join("ao_extreme.png")))
	print("wrote ao_extreme")

	# Also try it through the project's own viewport (root), in case the
	# SubViewport is the thing that drops it.
	env.ssao_enabled = true
	for i in 6:
		await process_frame
	await RenderingServer.frame_post_draw
	var img2: Image = get_root().get_texture().get_image()
	img2.save_png(ProjectSettings.globalize_path(OUT.path_join("ao_root.png")))
	print("wrote ao_root")
	quit(0)