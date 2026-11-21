extends SceneTree
## Print each hero's own arm geometry. The weapon pose is built from these
## numbers, so if a hero's arm measures short the gun compensates in the wrong
## direction — and Mike has been the problem rig all along.

func _initialize() -> void:
	for id in ["hopper", "eleven", "carla"]:
		var r := Rig.new()
		get_root().add_child(r)
		if not r.build(id):
			print("%s: build failed" % id)
			r.queue_free()
			continue
		print("%s  height=%.3f  skel=%s" % [id, r.height,
			"yes" if r.skel else "NO"])
		for side in ["l", "r"]:
			var g: Dictionary = r.arm_geo.get(side, {})
			if g.is_empty():
				print("   arm %s: MISSING" % side)
				continue
			var sh: Vector3 = g["root"]
			print("   arm %s: shoulder=(%.3f,%.3f,%.3f) ua=%.3f la=%.3f len=%.3f" % [
				side, sh.x, sh.y, sh.z, float(g["ua"]), float(g["la"]), float(g["len"])])
		# Bone names the rig actually has, for the enemy rig comparison.
		if r.skel:
			var names := []
			for i in r.skel.get_bone_count():
				names.append(r.skel.get_bone_name(i))
			print("   bones: %s" % ", ".join(names))
		r.queue_free()
		await process_frame
	quit()