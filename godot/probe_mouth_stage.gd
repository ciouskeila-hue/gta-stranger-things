extends SceneTree
## Whose is the white band across the crowd mouths?
##
## `probe_raw_mouth.gd` loads the .glb with NO rig code and the mouth is CLOSED —
## a normal smiling face. `probe_mouth_closeup.gd` photographs the same bodies
## through `rig.gd` at `_jaw = 0` and the mouth is a jagged white band. So the rig
## is moving geometry, and `_jaw` is not it (angle 0.0 deg on all four).
##
## This isolates WHICH stage does it, by photographing hopper's mouth after each
## one in turn, and printing where the head and jaw bones actually ended up:
##
##   built    straight out of Rig.build(), nothing animated
##   rest     plus every pose reset to the skeleton's rest
##   solved   plus one animate() tick with no clip and no speech
##   over     plus clear_bones_global_pose_override() on top of that
##
## If `rest` is closed and `built` is open, the load path (weights, limb solve)
## is the owner. If `rest` is open too, the mesh/skin itself is.
##
##   & $g --path <proj> -s probe_mouth_stage.gd [rig_id]

const OUT := "res://shots/mouthstage"

var _who := "hopper"


func _initialize() -> void:
	var a := OS.get_cmdline_user_args()
	if a.size() > 0:
		_who = String(a[0])
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(900, 700)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	var we := WorldEnvironment.new()
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.30, 0.34, 0.38)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(1, 1, 1)
	env.ambient_light_energy = 1.2
	we.environment = env
	vp.add_child(we)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-20, 0, 0)
	sun.light_energy = 1.5
	vp.add_child(sun)
	var cam := Camera3D.new()
	vp.add_child(cam)

	var rig := Rig.new()
	vp.add_child(rig)
	rig.build(_who)
	for i in 8:
		await process_frame
	var h := float(rig.get("height"))
	var fwd: Vector3 = rig.global_transform.basis.z
	if rig.skel != null:
		fwd = rig.skel.global_transform.basis.z
	fwd.y = 0.0
	fwd = fwd.normalized()
	var mouth := Vector3(rig.global_position.x, rig.global_position.y + h * 0.855,
		rig.global_position.z) + fwd * (h * 0.05)
	cam.fov = 20.0
	cam.near = 0.005
	cam.far = 20.0
	cam.global_position = mouth + fwd * 0.40
	cam.look_at(mouth, Vector3.UP)
	rig.call("place_fill_light", cam.global_position)
	for i in 4:
		await process_frame

	_dump(rig, "built")
	await _shot(vp, "%s_built" % _who)

	var sk: Skeleton3D = rig.get("skel") as Skeleton3D
	sk.clear_bones_global_pose_override()
	sk.reset_bone_poses()
	_dump(rig, "rest")
	await _shot(vp, "%s_rest" % _who)

	rig.call("animate", 1.0 / 60.0, 0.0, false, "")
	_dump(rig, "solved")
	await _shot(vp, "%s_solved" % _who)

	sk.clear_bones_global_pose_override()
	_dump(rig, "over")
	await _shot(vp, "%s_over" % _who)
	quit()


func _dump(rig: Rig, tag: String) -> void:
	var sk: Skeleton3D = rig.skel
	var parts: Array = []
	for n in ["head", "jaw", "jaw_end", "neck"]:
		var i := sk.find_bone(String(rig.call("model_bone", n)))
		if i < 0:
			continue
		var gp: Vector3 = (sk.global_transform * sk.get_bone_global_pose(i)).origin
		var gr: Vector3 = (sk.global_transform * sk.get_bone_global_rest(i)).origin
		var q: Quaternion = sk.get_bone_pose_rotation(i)
		parts.append("%s pose%s rest%s d=%.4f rot=%.1fdeg" % [
			n, _v(gp), _v(gr), gp.distance_to(gr), rad_to_deg(q.get_angle())])
	print("  [%s] %s" % [tag, " | ".join(parts)])


func _v(p: Vector3) -> String:
	return "(%.3f %.3f %.3f)" % [p.x, p.y, p.z]


func _shot(vp: SubViewport, name_: String) -> void:
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var img: Image = vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(name_ + ".png")))