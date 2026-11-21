extends SceneTree
## How many degrees did each finger joint ACTUALLY bend? The curl plan asks for
## CURL_MAX (77 deg) spread over three joints, so the proximal should swing ~36
## deg at curl 0.85. Compare the rest segment direction against the posed one.

func _initialize() -> void:
	var r := Rig.new()
	get_root().add_child(r)
	r.build("hopper")
	for side in ["l", "r"]:
		var p: Dictionary = r.fingers.get(side, {})
		if p.is_empty():
			print("no finger plan for %s" % side)
			continue
		print("=== %s" % side)
		for c in p["chains"]:
			var joints: Array = c["joints"]
			var shares: Array = c["share"]
			var axes: Array = c["axes"]
			var label := ""
			for j in joints.size():
				label += "%s " % r.skel.get_bone_name(int(joints[j]))
			print("  chain %s  shares=%s" % [label, str(shares)])
			for k in joints.size() - 1:
				var i0: int = joints[k]
				var i1: int = joints[k + 1]
				var rest_dir := (r.skel.get_bone_global_rest(i1).origin
					- r.skel.get_bone_global_rest(i0).origin).normalized()
				# Now curl, settle a frame, and measure again.
				Humanoid.set_curl(r.skel, r.fingers, 1.0)
				await process_frame
				var pose_dir := (r.skel.get_bone_global_pose(i1).origin
					- r.skel.get_bone_global_pose(i0).origin).normalized()
				var ang := rad_to_deg(acos(clampf(rest_dir.dot(pose_dir), -1.0, 1.0)))
				print("     %s->%s  bend=%.1f deg  (asked %.1f)" % [
					r.skel.get_bone_name(i0), r.skel.get_bone_name(i1), ang,
					rad_to_deg(1.35 * float(shares[k] if k < shares.size() else 0.1))])
				# And what the axis itself says: a pose rotation of angle A about
				# the local axis should produce exactly A of segment bend only if
				# the axis is perpendicular to the segment. Report the angle
				# between the bone-local axis and the bone-local segment direction.
				var rb: Basis = r.skel.get_bone_global_rest(i0).basis
				var local_seg := (rb.inverse() * rest_dir).normalized()
				var ax: Vector3 = axes[k]
				if ax.length() > 1e-5:
					print("        axis(bone-local)=%s  seg(bone-local)=%s  angle between=%.0f" % [
						str(ax.normalized().snapped(Vector3.ONE * 0.01)),
						str(local_seg.snapped(Vector3.ONE * 0.01)),
						rad_to_deg(acos(clampf(absf(ax.normalized().dot(local_seg)),
							-1.0, 1.0)))])
				Humanoid.set_curl(r.skel, r.fingers, 0.0)
				await process_frame
	quit()