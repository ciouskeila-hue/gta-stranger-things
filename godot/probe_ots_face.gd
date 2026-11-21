extends SceneTree
## Which side of the speaker's head is the cutscene lens on?
##
## The over-the-shoulder branch is *written* as "lens behind the ANCHOR, aimed at
## the SUBJECT", and reading it that way says the speaker's face fills the frame.
## The captured footage disagrees: the hero's speaking frames show the back of a
## head. Rather than re-read the geometry until it agrees, measure it.
##
## Per line, this prints the angle between the speaker's own forward and the
## direction from his head to the lens. Anything past 90 degrees means the lens is
## behind him, i.e. we are photographing his back.
##
##   & $g --path <proj> --headless -s probe_ots_face.gd

const MISSION := "m02"

func _initialize() -> void:
	# Awaiting straight inside `_initialize` lets the coroutine's frame get torn
	# down when the function returns, and the run died silently with exit -1 right
	# after the world finished building. playtest.gd drives the same scene through
	# `await _run()`, so do the same.
	await _run()
	quit()


func _run() -> void:
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	for i in 20:
		await process_frame
	var story: Story = main.get("story")
	var player: Player = main.get("player")
	var dir: Director = main.get("director")
	var cam: Camera3D = main.get("camera")
	# Any unlocked errand with two speakers will do. Hard-coding m02 failed on a
	# save where it was already done, and the point is the camera geometry, not
	# that one script.
	# Same fallback the capture probe needs: a played-through season offers no
	# missions, and this probe exists to measure the camera, not the save state.
	if story.available().is_empty():
		story.done.clear()
		print("[probe] no available mission; measuring against a fresh season")
	var m: Dictionary = {}
	for mm in story.available():
		var sc: Array = (mm as Dictionary).get("scene", [])
		var who := {}
		for l in sc:
			var w := String((l as Dictionary).get("who", ""))
			if w != "":
				who[w] = true
		if who.size() >= 2:
			m = mm
			break
	if m.is_empty():
		print("FAIL no mission with two speakers")
		return
	print("mission " + String(m.get("id", "?")))
	dir.call("run_scene", m, player.rig)
	var seen := {}
	# Long enough for the hero to get a line as well. The first pass stopped after
	# 361 talking frames of `ots|other` and never sampled `ots|hero`, which is the
	# case the capture looked worst in.
	for f in 2600:
		await process_frame
		if not dir.active:
			break
		var who_talking := bool(dir.talking.get("hero", false))
		var other_talking := bool(dir.talking.get("other", false))
		if not who_talking and not other_talking:
			continue
		var subject_rig: Node3D = player.rig if who_talking else dir.other_rig
		if subject_rig == null:
			continue
		var head: Vector3 = subject_rig.call("head_position")
		# The head BONE's own forward, not the rig node's yaw.
		#
		# This probe first used `subject_rig.rotation.y` and reported the lens at a
		# comfortable 24 degrees off the speaker's face on every frame — while the
		# captured picture was unmistakably the back of a head. The hero's rig is a
		# CHILD of Player: walking and turning rotate the Player node, so the rig's
		# own yaw stays 0 and the measurement was of a constant, not of the rig.
		# The listener's rig is spawned standalone with its yaw set directly, which
		# is why only the hero's numbers were wrong.
		var fwd := Vector3.ZERO
		var sk: Skeleton3D = subject_rig.get("skel") as Skeleton3D
		if sk != null:
			var hi: int = sk.find_bone(String(subject_rig.call("_bn", "head")))
			if hi >= 0:
				var g: Transform3D = sk.global_transform * sk.get_bone_global_pose(hi)
				fwd = g.basis.z
		if fwd.length() < 0.01:
			fwd = Vector3(sin(subject_rig.rotation.y), 0.0, cos(subject_rig.rotation.y))
		fwd.y = 0.0
		fwd = fwd.normalized()
		var to_cam := cam.global_position - head
		to_cam.y = 0.0
		var cosang := fwd.dot(to_cam.normalized()) if to_cam.length() > 1e-4 else 0.0
		var ang := rad_to_deg(acos(clampf(cosang, -1.0, 1.0)))
		var key := "%s|%s" % [String(dir._shot_kind), "hero" if who_talking else "other"]
		if not seen.has(key):
			seen[key] = {"n": 0, "behind": 0, "ang": 0.0, "dist": 0.0}
		var s: Dictionary = seen[key]
		s["n"] = int(s["n"]) + 1
		if ang > 90.0:
			s["behind"] = int(s["behind"]) + 1
		s["ang"] = float(s["ang"]) + ang
		s["dist"] = float(s["dist"]) + to_cam.length()
	print("--- lens vs speaker's face (90 deg = level with him, >90 = behind) ---")
	for k in seen.keys():
		var s: Dictionary = seen[k]
		var n := int(s["n"])
		print("%-14s n=%3d  behind=%3d (%d%%)  mean angle=%5.1f deg  mean dist=%.2f m" % [
			String(k), n, int(s["behind"]), 100 * int(s["behind"]) / maxi(n, 1),
			float(s["ang"]) / maxf(n, 1), float(s["dist"]) / maxf(n, 1)])
	quit()
	return