extends SceneTree
## Which ground term is drawing the checkerboard?
##
## The spawn frame shows a hard red/white/black chequer laid on the lawn. The
## atlas at that spot is plain pixel-art grass and a road junction, so the
## pattern is being made by the shader, not by the art. Three candidate terms
## can produce a hard-edged geometric pattern on a flat surface:
##   * the fitted normal map (ground_normal.png), whose slopes come from the
##     art's own luminance - the art's dither becomes an emboss,
##   * the micro surface bump (0.12 m finite difference over a 1024 tex),
##   * the three detail bands multiplied together.
## This renders the same pose four times, dropping one term each time, so the
## culprit is identified by picture instead of by guesswork.
##
## Run windowed (Vulkan); --headless draws nothing.

const OUT := "res://shots/ab"
const POSE := Vector3(-223.0, 0.2, 101.0)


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
	p.global_position = POSE
	if p.rig:
		p.rig.global_position = POSE
		p.rig.rotation.y = PI
		p.rig.visible = false
	p.yaw = 0.0
	p.pitch = -0.02
	p.snap_camera()

	var ground: MeshInstance3D = main.find_child("Ground", true, false) as MeshInstance3D
	var base := ground.material_override as ShaderMaterial

	var cases := {
		"0_all": {},
		"5_no_detail": {"detail_strength": 0.0, "normal_strength": 0.0, "micro_albedo": 0.0, "micro_bump": 0.0},
		"6_no_micro_at_all": {"micro_albedo": 0.0, "micro_bump": 0.0},
		"7_detail_only": {"normal_strength": 0.0, "micro_albedo": 0.0, "micro_bump": 0.0},
	}
	for tag in cases:
		var m := base.duplicate() as ShaderMaterial
		var over: Dictionary = cases[tag]
		for k in over:
			m.set_shader_parameter(k, over[k])
		ground.material_override = m
		for i in 8:
			await process_frame
		await RenderingServer.frame_post_draw
		var img: Image = root.get_texture().get_image()
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
		print("SHOT %s %s" % [tag, over])
	quit(0)