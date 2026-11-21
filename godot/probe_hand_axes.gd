extends SceneTree
## What is the hand bone's geometry at rest? To orient a palm onto a grip I need
## three facts per hand: the finger direction (where the fingers point), the palm
## normal (which way the palm faces), and how both relate to the bone's own local
## axes. Then a target basis can be built directly instead of guessed.

func _initialize() -> void:
	for id in ["hopper", "eleven", "carla"]:
		var r := Rig.new()
		get_root().add_child(r)
		r.build(id)
		for side in r.fingers.keys():
			var p: Dictionary = r.fingers[side]
			var hand_i: int = int(p["hand"])
			var rb: Basis = r.skel.get_bone_global_rest(hand_i).basis
			var wrist := r.skel.get_bone_global_rest(hand_i).origin
			var lateral: Vector3 = (p["lateral"] as Vector3).normalized()
			var sign: float = float(p["sign"])
			# Finger direction: from the wrist to the middle knuckle.
			var mid: String = "middle_01_" + String(side)
			var fdir := Vector3.ZERO
			var mi := r.skel.find_bone(mid)
			if mi >= 0:
				fdir = (r.skel.get_bone_global_rest(mi).origin - wrist).normalized()
			else:
				print("   (no bone %s)" % mid)
			# Palm normal: curling about (lateral*sign) moves the fingertip toward
			# the palm, so the palm-ward direction at the joint is
			# cross(axis, finger_dir).
			var palm_n := (lateral * sign).cross(fdir).normalized()
			print("=== %s %s" % [id, side])
			print("   rest basis X=%s Y=%s Z=%s" % [
				str(rb.x.snapped(Vector3.ONE * 0.01)),
				str(rb.y.snapped(Vector3.ONE * 0.01)),
				str(rb.z.snapped(Vector3.ONE * 0.01))])
			print("   wrist=%s  fdir=%s  lateral=%s  palm_n=%s" % [
				str(wrist.snapped(Vector3.ONE * 0.01)),
				str(fdir.snapped(Vector3.ONE * 0.01)),
				str(lateral.snapped(Vector3.ONE * 0.01)),
				str(palm_n.snapped(Vector3.ONE * 0.01))])
			# Which local axis is the palm normal, expressed in bone space?
			var local_palm := (rb.inverse() * palm_n).normalized()
			var local_fdir := (rb.inverse() * fdir).normalized()
			print("   local palm_n=%s  local fdir=%s" % [
				str(local_palm.snapped(Vector3.ONE * 0.01)),
				str(local_fdir.snapped(Vector3.ONE * 0.01))])
			# Bone-space directions the pose rotation preserves: the bone's own
			# rest direction in skeleton space.
			if r.along.has("hand_" + String(side)):
				print("   along=%s" % str((r.along["hand_" + String(side)] as Vector3).snapped(Vector3.ONE * 0.01)))
		r.queue_free()
	quit()