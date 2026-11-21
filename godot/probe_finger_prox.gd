extends SceneTree
## Open anomaly from an earlier measurement: on hopper's LEFT hand the index
## finger's PROXIMAL joint bent 0.0 degrees while the distal joints folded.
## Check it on every rig and every digit, so "the grip reads fine" is not the
## only evidence.

const RIGS := ["hopper", "eleven", "carla"]

func _initialize() -> void:
	for id in RIGS:
		var rig := Rig.new()
		get_root().add_child(rig)
		rig.build(String(id))
		if rig.fingers.is_empty():
			print("%s: no finger plan" % id)
			continue
		for side in ["l", "r"]:
			var p: Dictionary = rig.fingers.get(side, {})
			if p.is_empty():
				continue
			Humanoid.set_curl(rig.skel, rig.fingers, {side: 1.0})
			print("--- %s side=%s ---" % [id, side])
			for c in p["chains"]:
				var joints: Array = c["joints"]
				var angs: Array = []
				for j in joints:
					var q := rig.skel.get_bone_pose_rotation(int(j))
					angs.append("%s=%.3f" % [
						rig.skel.get_bone_name(int(j)), q.get_angle()])
				print("   %s" % " ".join(angs))
			Humanoid.set_curl(rig.skel, rig.fingers, 0.0)
	quit()