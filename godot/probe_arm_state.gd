extends SceneTree
## Why are the three scans stuck with their arms straight out?
##
## The renders show hopper/carla/eleven with both arms horizontal in every frame,
## rest and gesture alike, while mike's arms come down and gesture normally. That
## is the shape of an arm solve that never runs, not of a bad target. This prints,
## per rig and per frame: `arm_geo` (empty means `_place_arm` was never called),
## the shoulder and wrist positions, and the reach the pose asks for against the
## reach the arm has.
##
##   & $g --path <proj> -s probe_arm_state.gd

const IDS := ["mike", "hopper", "carla", "eleven"]
const DT := 1.0 / 60.0


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	var vp := SubViewport.new()
	vp.size = Vector2i(64, 64)
	vp.own_world_3d = true
	get_root().add_child(vp)
	var main: Node3D = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	vp.add_child(main)
	for i in 30:
		await process_frame
	main.set_process(false)
	var combat = main.get("combat")
	if combat != null:
		combat.set("weapon", null)
	for id in IDS:
		if String(main.player.rig.rig_id) != id:
			main.call("_swap_hero", id)
			for i in 12:
				await process_frame
		if combat != null:
			combat.set("weapon", null)
		var rig: Node3D = main.player.rig
		rig.call("stop_mocap")
		var ag: Dictionary = rig.get("arm_geo")
		print("=== %s  arm_geo keys=%s" % [id, str(ag.keys())])
		for side in ag:
			var g: Dictionary = ag[side]
			print("    %s root %s ua=%.3f la=%.3f len=%.3f palm=%.3f" % [
				String(side), _s(g["root"] as Vector3), float(g["ua"]),
				float(g["la"]), float(g["len"]), float(g["palm"])])
		if ag.size() == 0:
			continue
		var sk: Skeleton3D = rig.skel
		var foot_y := float(rig.get("height"))
		for frame in [0, 20, 60]:
			rig.set("_talk_prev", {})
			rig.call("play_gesture", "explain")
			for i in 60:
				rig.call("animate", DT, 0.0, true, "explain")
			var hl := sk.get_bone_global_pose(sk.find_bone(String(rig.call("_bn", "hand_l"))))
			var hr := sk.get_bone_global_pose(sk.find_bone(String(rig.call("_bn", "hand_r"))))
			var sl := sk.get_bone_global_pose(sk.find_bone(String(rig.call("_bn", "upperarm_l"))))
			var sr := sk.get_bone_global_pose(sk.find_bone(String(rig.call("_bn", "upperarm_r"))))
			var blend := float(rig.get("_arm_blend"))
			print("    after %3d frames  blend=%.2f  shoulder_l %s  hand_l %s  |L| y-drop %.3f" % [
				frame + 60, blend, _s(sl.origin), _s(hl.origin),
				float(sl.origin.y) - float(hl.origin.y)])
			print("                       shoulder_r %s  hand_r %s  |R| y-drop %.3f" % [
				_s(sr.origin), _s(hr.origin), float(sr.origin.y) - float(hr.origin.y)])
			break
	quit()


func _s(v: Vector3) -> String:
	return "(%.3f %.3f %.3f)" % [v.x, v.y, v.z]