extends SceneTree
## How much micro tooth does the near ground need?
##
## At 1.25 m off the floor every frame's lower half is a soft gradient: the
## atlas colour is read through a 2 m low-pass (zone colour only), and the
## micro height layer was tuned down to 0.16 to stop it looking like stains.
## The result is a lawn with no surface at all - the thing that most says
## "unfinished". This sweeps the micro albedo strength and writes one frame per
## value from the same pose, so the value can be picked from the picture instead
## of from a guess.
##
## Run windowed (Vulkan).

const OUT := "res://shots/micro"
const POSES := [
	["blocks", Vector3(281.0, 0.2, -139.0), -3.14],
	["spawn", Vector3(-223.0, 0.2, 101.0), 0.0],
]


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
	var ground: MeshInstance3D = main.find_child("Ground", true, false) as MeshInstance3D
	var base := ground.material_override as ShaderMaterial

	for pose in POSES:
		p.global_position = pose[1]
		if p.rig:
			p.rig.global_position = pose[1]
			p.rig.rotation.y = float(pose[2]) + PI
			p.rig.visible = false
		p.yaw = float(pose[2])
		p.pitch = -0.02
		p.snap_camera()
		for v in [0.0, 0.30, 0.55, 0.80]:
			var m := base.duplicate() as ShaderMaterial
			m.set_shader_parameter("micro_albedo", v)
			ground.material_override = m
			for i in 8:
				await process_frame
			await RenderingServer.frame_post_draw
			var img: Image = root.get_texture().get_image()
			img.save_png(ProjectSettings.globalize_path(
					OUT.path_join("%s_%02d.png" % [pose[0], int(v * 100)])))
			print("SHOT %s micro %.2f" % [pose[0], v])
	quit(0)