extends SceneTree
## Does ambient occlusion actually ground the town?
##
## Every prop, car and building in the frames meets the floor at the same value
## as the floor itself, so it reads as pasted on. SSAO is enabled in main.gd; this
## renders the same pose with it on and off, and measures the shadow line under a
## building and under the car rather than relying on the impression.
##
## Run windowed (Vulkan); --headless draws nothing.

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
	var on := env.ssao_enabled

	env.ssao_enabled = false
	env.ssil_enabled = false
	for i in 8:
		await process_frame
	await RenderingServer.frame_post_draw
	var a: Image = vp.get_texture().get_image()
	a.save_png(ProjectSettings.globalize_path(OUT.path_join("ao_off.png")))
	print("wrote ao_off")

	env.ssao_enabled = true
	env.ssil_enabled = true
	for i in 8:
		await process_frame
	await RenderingServer.frame_post_draw
	var b: Image = vp.get_texture().get_image()
	b.save_png(ProjectSettings.globalize_path(OUT.path_join("ao_on.png")))
	print("wrote ao_on")

	# Measure the difference where it should show: the bottom 40% of the frame.
	var diff := 0.0
	var n := 0
	var darker := 0
	for y in range(540, 900, 3):
		for x in range(0, 1600, 3):
			var ca := a.get_pixel(x, y)
			var cb := b.get_pixel(x, y)
			var la := ca.r * 0.2126 + ca.g * 0.7152 + ca.b * 0.0722
			var lb := cb.r * 0.2126 + cb.g * 0.7152 + cb.b * 0.0722
			diff += absf(lb - la)
			n += 1
			if lb < la - 0.02:
				darker += 1
	print("AO mean |delta| %.4f over %d px; %.1f%% of the lower frame got darker"
			% [diff / maxi(n, 1), n, 100.0 * darker / maxi(n, 1)])
	quit(0)