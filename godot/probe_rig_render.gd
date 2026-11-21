extends SceneTree
## The model, inside the rig, with no `main.tscn` and no camera logic: just the rig
## and a camera. Rendered at four hand-driven states. The point is to separate
## what the SKELETON holds (pose, which `reset_bone_poses()` clears and
## `get_bone_global_pose()` reports) from what the RENDERER holds (the
## `set_bone_global_pose_override` channel, which no reset clears and no getter
## reports). Every earlier probe read the first and drew conclusions about the
## second, which is how a model that measures perfect came out of the renderer
## with its jacket blown into wings.
##
##   & $g --path <proj> -s probe_rig_render.gd mike

const OUT := "res://shots/rigstate"

var _who := "mike"


func _initialize() -> void:
	if OS.get_cmdline_user_args().size() > 0:
		_who = String(OS.get_cmdline_user_args()[0])
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(420, 640)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	var we := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.30, 0.34, 0.38)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.85, 0.85, 0.85)
	env.ambient_light_energy = 0.7
	we.environment = env
	vp.add_child(we)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-40, 35, 0)
	sun.light_energy = 1.5
	vp.add_child(sun)
	var cam := Camera3D.new()
	vp.add_child(cam)
	cam.fov = 38.0
	cam.near = 0.02
	var rig: Node3D = (load("res://scripts/rig.gd") as GDScript).new()
	vp.add_child(rig)
	if not rig.call("build", _who):
		print("build failed")
		quit()
		return
	for i in 8:
		await process_frame
	var sk: Skeleton3D = rig.get("skel")
	var h := float(rig.get("height"))
	var feet: Vector3 = rig.global_position
	cam.global_position = feet + Vector3(0, h * 0.62, 2.4)
	cam.look_at(feet + Vector3(0, h * 0.55, 0), Vector3.UP)

	# (1) the instant the build returns — nothing has animated it.
	await _shot(vp, "%s_1_built" % _who)

	# (2) after reset_bone_poses(), which is what the previous probes did before
	#     declaring the rig clean.
	sk.reset_bone_poses()
	await _shot(vp, "%s_2_reset" % _who)

	# (3) overrides explicitly cleared, which reset_bone_poses does NOT do.
	for b in sk.get_bone_count():
		sk.set_bone_global_pose_override(b, Transform3D(), 0.0, false)
	await _shot(vp, "%s_3_novverride" % _who)

	# (4) one idle animation frame, so the rig's own solve is back on.
	rig.set("_talk_prev", {})
	rig.call("animate", 1.0 / 60.0, 0.0, false, "")
	for i in 3:
		await process_frame
	await _shot(vp, "%s_4_idle" % _who)
	quit()


func _shot(vp: SubViewport, name_: String) -> void:
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var img: Image = vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(name_ + ".png")))