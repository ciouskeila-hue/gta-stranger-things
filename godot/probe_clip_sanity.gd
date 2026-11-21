extends SceneTree
## Does a clip throw a bone outside the body? A shattered arm is a skinning
## stretch, and the way to see it as a number is the distance each bone's joint
## travels from its rest position: a hand 0.4 m from where the arm can reach is
## the shard, and no amount of shading hides it.
##
##   & $g --path <proj> --headless -s probe_clip_sanity.gd

const CLIPS := ["idle", "talk", "jog", "sit_talk", "walk", "crouch"]

func _initialize() -> void:
	for action in CLIPS:
		var rig := Rig.new()
		get_root().add_child(rig)
		if not rig.build("eleven", null):
			print("FAIL build")
			quit()
			return
		var skel: Skeleton3D = rig.skel
		if not rig.play_action(action):
			print("%-10s FAIL play_action" % action)
			rig.queue_free()
			continue
		rig._mc_want_blend = 1.0
		rig._mc_blend = 1.0
		var rest: Array = []
		for i in skel.get_bone_count():
			rest.append(skel.get_bone_global_rest(i).origin)
		var worst := 0.0
		var worst_name := ""
		var worst_len := 0.0
		for f in 90:
			rig.animate(1.0 / 60.0, 0.0, false, "")
			for i in skel.get_bone_count():
				var d: float = skel.get_bone_global_pose(i).origin.distance_to(rest[i])
				if d > worst:
					worst = d
					worst_name = String(skel.get_bone_name(i))
		# The longest bone in the rig is the yardstick: a joint that travels more
		# than a few bone-lengths from its rest spot is disconnected, not animated.
		for i in skel.get_bone_count():
			var p := skel.get_bone_parent(i)
			if p >= 0:
				worst_len = maxf(worst_len, skel.get_bone_global_rest(i).origin.distance_to(
					skel.get_bone_global_rest(p).origin))
		print("%-10s bind=%3d  max joint travel %.3f m (%s)  longest bone %.3f m  ratio %.1fx" % [
			action, rig._mc_bind.size(), worst, worst_name, worst_len,
			worst / maxf(worst_len, 0.001)])
		rig.queue_free()
	quit()