extends SceneTree
## Sweep the ground shader's `albedo_lod` and write one frame per value.
##
## The atlas is a hand-drawn map: at 8 px/m one concrete slab is 3-4 flat grey
## texels, one road is one grey, and every block edge is a hard 12 cm step. From
## 1.25 m the camera magnifies those into 1-3 m rectangles, which is why the
## street floor still reads as a picture. Raising the colour LOD averages the
## flat blocks toward their neighbours while the micro surface supplies the
## tooth, so what is left is colour and markings rather than tiles.
##
## The point of the sweep is to pick a value by looking, not by taste from the
## top of my head: 0.0 / 1.0 / 1.5 / 2.0 / 3.0 from the same pose.
##
## Run windowed (Vulkan); --headless draws nothing.

const OUT := "res://shots/lod"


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
		p.rig.visible = false       # the hero blocks the near floor in this pose
	p.yaw = 0.0
	p.pitch = -0.10
	p.snap_camera()
	for i in 10:
		await process_frame

	var cam: Camera3D = main.get("camera") as Camera3D
	var ground: MeshInstance3D = main.find_child("Ground", true, false) as MeshInstance3D
	var base := ground.material_override as ShaderMaterial
	if base == null:
		print("NO SHADER")
		quit(1)
		return

	for lod in [0.0, 1.0, 1.5, 2.0, 3.0]:
		var m := base.duplicate() as ShaderMaterial
		m.set_shader_parameter("albedo_lod", lod)
		ground.material_override = m
		for i in 8:
			await process_frame
		await RenderingServer.frame_post_draw
		var img: Image = vp.get_texture().get_image()
		var tag := "lod_%s" % str(lod).replace(".", "p")
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
		print("wrote ", tag)
	quit(0)