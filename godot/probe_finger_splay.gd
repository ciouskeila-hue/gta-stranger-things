extends SceneTree
## Close-up renders of the carry show the fingers FANNED while holding the
## fore-end, even though the measured curl is 0.85 and every fingertip ends up
## 3-6 cm from the bore axis (i.e. on the wood).
##
## Those two facts are compatible: the scans were captured with the fingers
## spread, and `Humanoid.set_curl` only rotates each chain about its own curl
## axis. Curling a splayed hand gives a splayed claw — the fingers close onto the
## rod at different points along it instead of stacking side by side.
##
## Measure the fan: the gap between ADJACENT fingertips, in the grip pose and in
## the rest pose. A real grip on a 4 cm fore-end puts them within ~1.5 cm.

const IDS := ["hopper", "eleven", "carla"]


func _initialize() -> void:
	await process_frame
	for id in IDS:
		var r := Rig.new()
		get_root().add_child(r)
		r.build(String(id))
		var plan: Dictionary = r.fingers.get("l", {})
		if plan.is_empty():
			print("%s: no finger plan" % id)
			r.queue_free()
			continue
		var order := ["index", "middle", "ring", "little", "thumb"]
		print("=== %s ===" % id)
		for curl in [0.0, 0.85]:
			Humanoid.set_curl(r.skel, r.fingers, {"l": float(curl), "r": 0.0})
			await process_frame
			var tips := {}
			for c in plan["chains"]:
				# Chains carry no name field: identify each digit by the bone name of
				# its distal joint, which `curl_plan` guarantees is mapped and real.
				var joints: Array = c["joints"]
				var last := int(joints[joints.size() - 1])
				var bn := String(r.skel.get_bone_name(last)).to_lower()
				for d in order:
					if bn.begins_with(d):
						tips[d] = r.skel.get_bone_global_pose(last).origin
			var gaps: Array = []
			var prev := ""
			for nm in order:
				if not tips.has(nm):
					continue
				if prev != "" and prev != "thumb":
					gaps.append("%s-%s=%.3f" % [prev, nm,
						(tips[prev] as Vector3).distance_to(tips[nm] as Vector3)])
				prev = nm
			print("  curl=%.2f  %s" % [curl, " ".join(gaps)])
			# Thumb to index: a real grip brings the thumb across, so this should be
			# a HAND-LENGTH scale number (5-9 cm), not a splayed 15 cm.
			if tips.has("thumb") and tips.has("index"):
				print("        thumb-index=%.3f" % (tips["thumb"] as Vector3).distance_to(
					tips["index"] as Vector3))
		Humanoid.set_curl(r.skel, r.fingers, 0.0)
		r.queue_free()
	quit()