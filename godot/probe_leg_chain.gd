extends SceneTree
## Where does animate() actually PUT the leg bones, versus their rest?
##
## `probe_ankle.gd` ruled out the foot's LOCAL pose rotation (0.0 deg on every
## tick) because `_aim` writes GLOBAL overrides and `get_bone_pose_rotation` cannot
## see those. The tear at the ankle joins a vertex weighted `lowerleg_l 0.974` to
## one weighted `lowerleg_l 0.599 / foot_l 0.401` across 17 mm, so the 40% foot
## influence is being dragged somewhere far from the 97% shin. This prints, in
## skeleton space, per leg:
##
##   rest origin of upperleg / lowerleg / foot / ball
##   post-tick origin of the same
##   the delta, and the gap between the lowerleg's END and the foot's START
##   (they must coincide; a gap is a hole in the mesh)
##
##   & $g --path <proj> -s probe_leg_chain.gd [rig_id]

var _who := "mike_fixed"


func _initialize() -> void:
	var a := OS.get_cmdline_user_args()
	if a.size() > 0:
		_who = String(a[0])
	await _run()
	quit()


func _run() -> void:
	var main: Node3D = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	get_root().add_child(main)
	for i in 40:
		await process_frame
	main.call("freeze_quality", 0.5, 2)
	main.set_process(false)
	if String(main.player.rig.rig_id) != _who:
		main.call("_swap_hero", _who)
		for i in 16:
			await process_frame
	var rig: Node3D = main.player.rig
	rig.call("stop_mocap")
	var sk: Skeleton3D = rig.get("skel") as Skeleton3D
	for side in ["l", "r"]:
		print("=== side %s" % side)
		for n in ["upperleg_" + String(side), "lowerleg_" + String(side),
				"foot_" + String(side), "ball_" + String(side)]:
			var i := sk.find_bone(String(rig.call("model_bone", n)))
			if i < 0:
				print("   %-11s MISSING" % n)
				continue
			print("   %-11s GLOBAL rest %s" % [n, _v(sk.get_bone_global_rest(i).origin)])
	rig.call("animate", 1.0 / 60.0, 0.0, false, "")
	await process_frame
	print("--- after ONE animate tick at speed 0")
	for side in ["l", "r"]:
		print("=== side %s" % side)
		for n in ["upperleg_" + String(side), "lowerleg_" + String(side),
				"foot_" + String(side), "ball_" + String(side)]:
			var i := sk.find_bone(String(rig.call("model_bone", n)))
			if i < 0:
				continue
			var r: Vector3 = sk.get_bone_global_rest(i).origin
			var p: Vector3 = sk.get_bone_global_pose(i).origin
			print("   %-11s rest %s  pose %s  moved %.4f m" % [n, _v(r), _v(p), r.distance_to(p)])
		# The ankle joint is the lowerleg's tip and the foot's base. If those two
		# differ the shin and the shoe are not connected.
		var li := sk.find_bone(String(rig.call("model_bone", "lowerleg_" + String(side))))
		var fi := sk.find_bone(String(rig.call("model_bone", "foot_" + String(side))))
		if li >= 0 and fi >= 0:
			var lr := sk.get_bone_global_rest(li)
			var fr := sk.get_bone_global_rest(fi)
			var lp := sk.get_bone_global_pose(li)
			var fp := sk.get_bone_global_pose(fi)
			# rest length of the shin segment, and the posed distance between the
			# lowerleg joint and the foot joint
			var rest_seg := lr.origin.distance_to(fr.origin)
			var pose_seg := lp.origin.distance_to(fp.origin)
			print("   shin->ankle segment: rest %.4f m  posed %.4f m  ratio %.2f" % [
				rest_seg, pose_seg, pose_seg / maxf(rest_seg, 1e-6)])
			# and the leg's total length from hip to foot
			var ui := sk.find_bone(String(rig.call("model_bone", "upperleg_" + String(side))))
			if ui >= 0:
				var ur := sk.get_bone_global_rest(ui).origin
				var up := sk.get_bone_global_pose(ui).origin
				print("   hip->foot: rest %.4f  posed %.4f  ratio %.2f" % [
					ur.distance_to(fr.origin), up.distance_to(fp.origin),
					up.distance_to(fp.origin) / maxf(ur.distance_to(fr.origin), 1e-6)])
				print("   leg_geo[%s] = %s" % [side, str(rig.get("leg_geo").get(side))])
	quit()


func _v(p: Vector3) -> String:
	return "(%.3f %.3f %.3f)" % [p.x, p.y, p.z]