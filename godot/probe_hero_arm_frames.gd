extends SceneTree
## Finds the frame where the hero's right arm blows apart, and reports what the
## procedural code was ASKING for at that moment.
##
## Context: the story capture shows Mike's right arm stretched into dark shards
## around frame 150. The mocap layer is provably not involved (his bind table is
## empty and the blend is zero), so this is the procedural arm IK. A shard like
## that is a skinning stretch: the hand was driven far outside the arm's reach and
## the mesh between shoulder and wrist got pulled with it.
##
##   & $g --path <proj> --headless -s probe_hero_arm_frames.gd

func _initialize() -> void:
	var main: Node = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	for i in 60:
		await process_frame

	var player = main.get("player")
	var rig = player.rig
	var skel: Skeleton3D = rig.skel
	var sh := skel.find_bone(rig.model_bone("upperarm_r"))
	var el := skel.find_bone(rig.model_bone("lowerarm_r"))
	var wr := skel.find_bone(rig.model_bone("hand_r"))
	print("bones shoulder=%d elbow=%d wrist=%d" % [sh, el, wr])
	var up_len := (skel.get_bone_global_rest(el).origin
		- skel.get_bone_global_rest(sh).origin).length()
	var lo_len := (skel.get_bone_global_rest(wr).origin
		- skel.get_bone_global_rest(el).origin).length()
	print("arm lengths: upper=%.3f lower=%.3f  max reach=%.3f m" % [
		up_len, lo_len, up_len + lo_len])

	# Run the opening beat and then a stretch of frames, reporting the reach.
	var worst := 0.0
	var worst_frame := -1
	for f in 260:
		await process_frame
		var s := skel.get_bone_global_pose(sh).origin
		var w := skel.get_bone_global_pose(wr).origin
		var reach := s.distance_to(w)
		if reach > worst:
			worst = reach
			worst_frame = f
		# The shoulder-to-wrist distance can never exceed upper+lower; anything
		# beyond it means the two bones were solved independently and the skin
		# between them is being stretched.
		if reach > up_len + lo_len + 0.02 and f % 1 == 0:
			print("  frame %3d  shoulder->wrist %.3f m  OVER by %.3f m  hold_blend=%.2f arm_blend=%.2f" % [
				f, reach, reach - (up_len + lo_len), rig._hold_blend, rig._arm_blend])
	print("worst frame %d reach %.3f m (limit %.3f)" % [worst_frame, worst, up_len + lo_len])
	quit()