extends SceneTree
## Final check on the talking animation, rig by rig: every rig must move its jaw
## AND its hands while speaking, and must hold still while silent. This is the
## user's requirement stated plainly — mouths move, hands gesture — so it is
## measured rather than eyeballed.

const RigScript := preload("res://scripts/rig.gd")
const RIGS := ["mike", "hopper", "eleven", "carla"]


func _initialize() -> void:
	var vp := SubViewport.new()
	vp.size = Vector2i(32, 32)
	vp.own_world_3d = true
	get_root().add_child(vp)
	var ok := true
	for id in RIGS:
		var rig: Node3D = RigScript.new()
		vp.add_child(rig)
		if not rig.build(id):
			print("FAIL %s: build" % id)
			ok = false
			continue
		var skel: Skeleton3D = rig.skel
		var ji := skel.find_bone("jaw")
		var je := skel.find_bone("jaw_end")
		var hi := skel.find_bone("head")
		var hr := skel.find_bone("hand_r")
		if ji < 0 or je < 0:
			print("FAIL %s: no jaw bone (jaw=%d jaw_end=%d)" % [id, ji, je])
			ok = false
			rig.queue_free()
			continue
		if not rig.along.has("jaw") or rig.along["jaw"].length() < 1e-6:
			print("FAIL %s: jaw has no direction" % id)
			ok = false

		# Silent: nothing should move.
		for i in 30:
			rig.animate(1.0 / 60.0, 0.0, false)
		skel.force_update_all_bone_transforms()
		var rest_tip := skel.get_bone_global_pose(je).origin
		var rest_hand := skel.get_bone_global_pose(hr).origin

		# Speaking: both should.
		# Travel is measured in 3D, not on Y alone: the jaw swings down and back
		# together, so a Y-only range reports Mike's mouth at 4 mm while it is
		# actually moving 21 mm. The point is whether the mouth moves at all.
		var jaw_mm := 0.0
		var hand_mm := 0.0
		for i in 120:
			rig.animate(1.0 / 60.0, 0.0, true, "explain")
			skel.force_update_all_bone_transforms()
			var t := skel.get_bone_global_pose(je).origin
			var h := skel.get_bone_global_pose(hr).origin
			jaw_mm = maxf(jaw_mm, t.distance_to(rest_tip) * 1000.0)
			hand_mm = maxf(hand_mm, h.distance_to(rest_hand) * 1000.0)

		# Back to silence: the mouth must close, not stay hanging open.
		for i in 45:
			rig.animate(1.0 / 60.0, 0.0, false)
		skel.force_update_all_bone_transforms()
		var closed := skel.get_bone_global_pose(je).origin.distance_to(rest_tip) * 1000.0

		var pass_jaw := jaw_mm > 4.0
		var pass_hand := hand_mm > 8.0
		var pass_close := closed < 2.0
		if not (pass_jaw and pass_hand and pass_close):
			ok = false
		print("%-7s jaw %5.1f mm  hand %5.1f mm  recloses to %4.1f mm   %s" % [
			id, jaw_mm, hand_mm, closed,
			"OK" if (pass_jaw and pass_hand and pass_close) else "FAIL"])
		rig.queue_free()
	print("RESULT: " + ("all rigs speak" if ok else "FAILURES above"))
	quit()