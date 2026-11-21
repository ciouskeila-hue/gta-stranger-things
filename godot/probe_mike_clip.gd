extends SceneTree
## What does a 53-slot library clip actually do to Mike, whose rig fills only 21
## of the 56 standard slots? A clip that animates 87 bones on Eleven could be
## throwing Mike's arms into a walk on a rig with no clavicles, no fingers and a
## hand-made jaw. That is worth a number before more clips are wired to him.
##
##   & $g --path <proj> --headless -s probe_mike_clip.gd

const ACTIONS := ["idle", "talk", "sit_talk"]

func _initialize() -> void:
	for action in ACTIONS:
		var rig := Rig.new()
		get_root().add_child(rig)
		if not rig.build("mike", null):
			print("FAIL build mike")
			quit()
			return
		var skel: Skeleton3D = rig.skel
		if not rig.play_action(action):
			print("%-8s FAIL resolve" % action)
			rig.queue_free()
			continue
		rig._mc_want_blend = 1.0
		rig._mc_blend = 1.0
		var rest: Array = []
		var glen: Array = []
		for i in skel.get_bone_count():
			rest.append(skel.get_bone_global_rest(i).origin)
			var p := skel.get_bone_parent(i)
			if p >= 0:
				glen.append(skel.get_bone_global_rest(i).origin.distance_to(
					skel.get_bone_global_rest(p).origin))
		var worst_bone := ""
		var worst := 0.0
		var arm_travel := 0.0
		var hand_l := skel.find_bone(rig.model_bone("hand_l"))
		var hand_r := skel.find_bone(rig.model_bone("hand_r"))
		var hl0: Vector3 = rest[hand_l] if hand_l >= 0 else Vector3.ZERO
		var hr0: Vector3 = rest[hand_r] if hand_r >= 0 else Vector3.ZERO
		for f in 120:
			rig.animate(1.0 / 60.0, 0.0, false, "")
			for i in skel.get_bone_count():
				var d: float = skel.get_bone_global_pose(i).origin.distance_to(rest[i])
				if d > worst:
					worst = d
					worst_bone = String(skel.get_bone_name(i))
			if hand_l >= 0:
				arm_travel = maxf(arm_travel,
					skel.get_bone_global_pose(hand_l).origin.distance_to(hl0))
			if hand_r >= 0:
				arm_travel = maxf(arm_travel,
					skel.get_bone_global_pose(hand_r).origin.distance_to(hr0))
		print("%-8s bind=%2d  worst joint travel %.3f m (%s)  hand travel %.3f m" % [
			action, rig._mc_bind.size(), worst, worst_bone, arm_travel])
		rig.queue_free()
	quit()