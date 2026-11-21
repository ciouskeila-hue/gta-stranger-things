extends SceneTree
## Render mike's torso mid-gesture, at the angle the game actually solves.
##
## Every number so far says the sleeve opens a gap; none of them says what that
## looks like. A 48 mm edge stretch on a 59 mm edge is a pocket mouth yawning,
## and a yawning pocket is not a bat wing — so the render decides which defect
## is being fixed before any code changes.
##
##   & $g --path <proj> -s probe_gesture_render.gd [rig] [gesture]

const OUT := "res://shots/gesture"

var _who := "mike"
var _ges := "explain"


func _initialize() -> void:
	var a := OS.get_cmdline_user_args()
	if a.size() > 0:
		_who = String(a[0])
	if a.size() > 1:
		_ges = String(a[1])
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(560, 760)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	var we := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.28, 0.32, 0.36)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.9, 0.9, 0.9)
	env.ambient_light_energy = 1.0
	we.environment = env
	vp.add_child(we)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-35, 30, 0)
	sun.light_energy = 1.6
	vp.add_child(sun)
	var cam := Camera3D.new()
	vp.add_child(cam)
	cam.fov = 42.0
	cam.near = 0.02
	var rig: Node3D = (load("res://scripts/rig.gd") as GDScript).new()
	vp.add_child(rig)
	if not rig.call("build", _who):
		print("build failed")
		quit()
		return
	for i in 8:
		await process_frame
	var h := float(rig.get("height"))
	var feet: Vector3 = rig.global_position
	# Torso framing: the jacket, the pockets and both sleeves fill the frame.
	cam.global_position = feet + Vector3(0.0, h * 0.62, 1.35)
	cam.look_at(feet + Vector3(0, h * 0.65, 0), Vector3.UP)

	# Rest.
	await _shot(vp, "%s_%s_0_rest" % [_who, _ges])

	# Fully blended into the gesture, settled. `_arm_blend` is eased over ~7 Hz,
	# so a single frame is 1/60 of the way in; drive it by hand.
	rig.set("_speaking", true)
	rig.set("_arm_blend", 1.0)
	rig.set("_gesture", _ges)
	rig.set("_talk_prev", {})
	for i in 40:
		rig.call("animate", 1.0 / 60.0, 0.0, true, _ges)
	for i in 3:
		await process_frame
	await _shot(vp, "%s_%s_1_gesture" % [_who, _ges])

	# Report the solved angles so the image has a number next to it.
	var sk: Skeleton3D = rig.get("skel")
	for side in ["l", "r"]:
		var ui := sk.find_bone(rig.call("model_bone", "upperarm_" + String(side)))
		var li := sk.find_bone(rig.call("model_bone", "lowerarm_" + String(side)))
		var hi := sk.find_bone(rig.call("model_bone", "hand_" + String(side)))
		if ui < 0 or li < 0 or hi < 0:
			continue
		var u: Vector3 = sk.get_bone_global_pose(ui).origin
		var l: Vector3 = sk.get_bone_global_pose(li).origin
		var w: Vector3 = sk.get_bone_global_pose(hi).origin
		var rest_dir: Vector3 = (rig.get("along")["upperarm_" + String(side)] as Vector3)
		var d := (l - u).normalized()
		var ang := rad_to_deg(acos(clampf(d.dot(rest_dir.normalized()), -1.0, 1.0)))
		print("%s upperarm_%s: deflection=%.1f deg  elbow=%.1f deg  wrist=(%.3f %.3f %.3f)" % [
			_who, side, ang,
			rad_to_deg(acos(clampf((w - l).normalized().dot(d), -1.0, 1.0))),
			w.x, w.y, w.z])
	quit()


func _shot(vp: SubViewport, name_: String) -> void:
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var img: Image = vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(name_ + ".png")))
		print("wrote %s" % name_)