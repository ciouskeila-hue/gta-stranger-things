extends SceneTree
## Verify the unified humanoid layer on the real rigs: the slot coverage, the
## finger curl sign (a wrong sign bends fingers out the BACK of the hand), and
## whether a two-handed weapon actually gets a left hand on its fore-end.
##
## Renders close-ups of the right hand at curl 0 and curl 1, because the sign is
## a visual fact, not a number.

const OUT := "res://shots/grip"
const WEAPONS := ["revolver", "shotgun", "rifle"]

var _vp: SubViewport
var _cam: Camera3D
## Headless never emits frame_post_draw, so any `await` on it hangs the process
## forever. Geometry measurement does not need pixels; set HAWKINS_NO_SHOTS=1.
var _shots := true


func _initialize() -> void:
	_shots = OS.get_environment("HAWKINS_NO_SHOTS") != "1"
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	_vp = SubViewport.new()
	_vp.size = Vector2i(720, 720)
	_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_vp.own_world_3d = true
	get_root().add_child(_vp)
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.08, 0.09, 0.10)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.7, 0.72, 0.78)
	e.ambient_light_energy = 1.2
	env.environment = e
	_vp.add_child(env)
	var sun := DirectionalLight3D.new()
	sun.rotation = Vector3(deg_to_rad(-35), deg_to_rad(40), 0)
	sun.light_energy = 1.6
	_vp.add_child(sun)
	_cam = Camera3D.new()
	_cam.fov = 30.0
	_vp.add_child(_cam)

	for id in ["mike", "hopper", "eleven", "carla"]:
		var r := Rig.new()
		_vp.add_child(r)
		r.build(id)
		print("=== %s  height=%.3f  humanoid=%s  finger_sides=%s" % [
			id, r.height, Humanoid.coverage(r.skel), str(r.fingers.keys())])
		for side in r.fingers.keys():
			var p: Dictionary = r.fingers[side]
			print("    side %s normal=%s sign=%.0f chains=%d" % [
				side, str(p["normal"]), float(p["sign"]),
				(p["chains"] as Array).size()])
		if not r.fingers.is_empty() and _shots:
			r._curl_r = 1.0
			r._curl_l = 1.0
			Humanoid.set_curl(r.skel, r.fingers, {"l": 1.0, "r": 1.0})
			await _hand_shot(id + "_fist", r, "r")
			Humanoid.set_curl(r.skel, r.fingers, {"l": 0.0, "r": 0.0})
			await _hand_shot(id + "_open", r, "r")

		# Grip geometry, per weapon.
		for wid in WEAPONS:
			var w := Weapon.new()
			_vp.add_child(w)
			w.equip(wid)
			r.hold_on = true
			w.place(r, (r.arm_geo.get("r", {}) as Dictionary).get("root", Vector3.ZERO).y,
				0.0, r.height / 1.80)
			var rg: Dictionary = r.arm_geo.get("r", {})
			var lg: Dictionary = r.arm_geo.get("l", {})
			var rreach: float = float(rg.get("len", 0.0)) * 0.94
			var lreach: float = float(lg.get("len", 0.0)) * 0.94
			var to_grip := (w.grip_point - (rg["root"] as Vector3)).length() if not rg.is_empty() else -1.0
			var to_fore := (w.fore_point - (lg["root"] as Vector3)).length() if w.fore_point != Vector3.ZERO else -1.0
			print("    %-8s grip_dist=%.3f/r=%.3f  fore=%s dist=%.3f/l=%.3f  muzz=%s" % [
				wid, to_grip, rreach,
				"SET" if w.fore_point != Vector3.ZERO else "none",
				to_fore, lreach, str(w.muzzle_point.snapped(Vector3.ONE * 0.01))])
			w.queue_free()
		r.queue_free()
		for i in 4:
			await process_frame
	print("done")
	quit()


func _hand_shot(tag: String, r: Rig, side: String) -> void:
	var nm := "hand_" + side
	var idx := r.skel.find_bone(nm)
	if idx < 0:
		return
	var at := r.skel.global_transform * r.skel.get_bone_global_pose(idx).origin
	# Look at the palm from the side the fingers curl toward: the tip of the
	# middle finger tells us which way, so the camera can be put where a wrong
	# sign would be unmistakable.
	var mid := r.skel.find_bone("middle_03_" + side)
	var tip := at
	if mid >= 0:
		tip = r.skel.global_transform * r.skel.get_bone_global_pose(mid).origin
	_cam.global_position = at + Vector3(-0.16, 0.06, 0.20) if side == "r" \
		else at + Vector3(0.16, 0.06, 0.20)
	_cam.look_at(at, Vector3.UP)
	for i in 3:
		await process_frame
	await RenderingServer.frame_post_draw
	var img := _vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
	print("    shot %s hand=%s tip=%s cam=%s" % [
		tag, str(at.snapped(Vector3.ONE * 0.001)), str(tip.snapped(Vector3.ONE * 0.001)),
		str(_cam.global_position.snapped(Vector3.ONE * 0.001))])
