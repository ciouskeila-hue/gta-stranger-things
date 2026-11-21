extends SceneTree
## Does the curl fold the fingers toward the PALM or through the BACK of the hand?
##
## The claim being tested is physical and checkable: apply the plan at full
## amount, and see which side of the hand plane the fingertips end up on. The
## palm side is fixed independently of the plan, from the thumb arch, so a plan
## whose sign is wrong cannot pass by agreeing with itself.
##
##   & $g --path <proj> -s probe_curl_dir.gd

const MODELS := {
	"hopper": "res://assets/people/eric.glb",
	"eleven": "res://assets/people/claudia.glb",
	"carla": "res://assets/people/carla.glb",
}
const OUT := "res://shots/curl"


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(420, 720)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	var env := WorldEnvironment.new()
	var e := Environment.new()
	e.background_mode = Environment.BG_COLOR
	e.background_color = Color(0.2, 0.21, 0.24)
	e.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	e.ambient_light_color = Color(0.7, 0.7, 0.75)
	e.ambient_light_energy = 1.4
	env.environment = e
	vp.add_child(env)
	var key := DirectionalLight3D.new()
	key.rotation = Vector3(deg_to_rad(-20), deg_to_rad(25), 0)
	key.light_energy = 2.0
	vp.add_child(key)
	var cam := Camera3D.new()
	cam.fov = 30.0
	cam.near = 0.01
	vp.add_child(cam)

	for id in MODELS:
		var ps := load(String(MODELS[id])) as PackedScene
		if ps == null:
			continue
		var inst: Node3D = ps.instantiate()
		vp.add_child(inst)
		for i in 6:
			await process_frame
		var sk := _skel(inst)
		if sk == null:
			inst.queue_free()
			continue
		var res := Humanoid.resolve(sk)
		var plan := Humanoid.curl_plan(sk)
		print("=== %s" % id)
		for side in ["l", "r"]:
			if not plan.has(side):
				print("  %s no plan" % side)
				continue
			var cap := "Left" if side == "l" else "Right"
			var mid := _at(sk, res, cap + "MiddleProximal")
			var idxp := _at(sk, res, cap + "IndexProximal")
			var littp := _at(sk, res, cap + "LittleProximal")
			var thumb := _at(sk, res, cap + "ThumbProximal")
			var tipb := _tip(sk, res, cap)
			if mid == Vector3.INF or tipb == Vector3.INF or thumb == Vector3.INF:
				print("  %s missing geometry" % side)
				continue
			var lateral := (littp - idxp).normalized()
			var plane_n := lateral.cross((tipb - mid).normalized()).normalized()
			var palm_n := plane_n if (thumb - mid).dot(plane_n) >= 0.0 else -plane_n
			var before := (tipb - mid).dot(palm_n)
			Humanoid.set_curl(sk, plan, {"l": 0.0, "r": 0.0})
			for i in 3:
				await process_frame
			var rest_tip := _bone_tip_now(sk, res, cap)
			Humanoid.set_curl(sk, plan, {"l": 1.0, "r": 1.0})
			for i in 3:
				await process_frame
			var curled_tip := _bone_tip_now(sk, res, cap)
			var after := (curled_tip - mid).dot(palm_n)
			# `palm_n` points at the thumb arch, i.e. out of the PALM. A curl that
			# folds the fingers into the palm therefore INCREASES their projection on
			# it. (The first version of this line had the comparison the other way
			# round and labelled every correct hand "BACK OF HAND".)
			var verdict := "PALM" if after > before else "BACK OF HAND"
			# What the OLD sign test would have chosen: the one whose fingertip lands
			# closer to the wrist. Printed so the claim "that test is degenerate" gets
			# a number instead of an argument.
			var hand_at := _at(sk, res, cap + "Hand")
			var wrist_score := {}
			for sgn in [1.0, -1.0]:
				var tot := 0.0
				for dgt in ["Index", "Middle", "Ring", "Little"]:
					var nm := String(res.get(cap + dgt + "Distal", ""))
					if nm == "":
						continue
					var bi := sk.find_bone(nm)
					if bi < 0:
						continue
					tot += sk.get_bone_global_rest(bi).origin.distance_to(hand_at)
				wrist_score[sgn] = tot
			print("  %s sign=%+.0f  tip rel palm-plane %.4f -> %.4f  moved %+.4f  => curls to %s" % [
				side, float((plan[side] as Dictionary)["sign"]), before, after,
				after - before, verdict])
			print("    wrist-distance test: +1 %.4f vs -1 %.4f (difference %.8f) — %s" % [
				float(wrist_score[1.0]), float(wrist_score[-1.0]),
				absf(float(wrist_score[1.0]) - float(wrist_score[-1.0])),
				"NO INFORMATION" if absf(float(wrist_score[1.0])
					- float(wrist_score[-1.0])) < 1e-4 else "discriminates"])
			# Photograph the curled hand, close up, from the palm side.
			if hand_at != Vector3.INF:
				cam.global_position = hand_at - palm_n * 0.26 + Vector3(0, 0.03, 0)
				cam.look_at(hand_at, Vector3.UP)
				await RenderingServer.frame_post_draw
				await RenderingServer.frame_post_draw
				var img: Image = vp.get_texture().get_image()
				if img:
					img.save_png(ProjectSettings.globalize_path(
						OUT.path_join("%s_%s_curl.png" % [id, side])))
				cam.global_position = hand_at - palm_n * 0.26 + Vector3(0, 0.03, 0) \
					+ lateral * 0.16
				cam.look_at(hand_at, Vector3.UP)
				await RenderingServer.frame_post_draw
				await RenderingServer.frame_post_draw
				var im2: Image = vp.get_texture().get_image()
				if im2:
					im2.save_png(ProjectSettings.globalize_path(
						OUT.path_join("%s_%s_side.png" % [id, side])))
			Humanoid.set_curl(sk, plan, {"l": 0.0, "r": 0.0})
		inst.queue_free()
		await process_frame
	quit()


func _tip(sk: Skeleton3D, res: Dictionary, cap: String) -> Vector3:
	var nm := String(res.get(cap + "MiddleDistal", ""))
	if nm == "":
		return Vector3.INF
	var i := sk.find_bone(nm)
	if i < 0:
		return Vector3.INF
	return sk.get_bone_global_rest(i).origin


func _bone_tip_now(sk: Skeleton3D, res: Dictionary, cap: String) -> Vector3:
	var nm := String(res.get(cap + "MiddleDistal", ""))
	if nm == "":
		return Vector3.INF
	var i := sk.find_bone(nm)
	if i < 0:
		return Vector3.INF
	for c in sk.get_bone_count():
		if sk.get_bone_parent(c) == i:
			return sk.get_bone_global_pose(c).origin
	return sk.get_bone_global_pose(i).origin


func _at(sk: Skeleton3D, res: Dictionary, slot: String) -> Vector3:
	var nm := String(res.get(slot, ""))
	if nm == "":
		return Vector3.INF
	var i := sk.find_bone(nm)
	return sk.get_bone_global_rest(i).origin if i >= 0 else Vector3.INF


func _skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _skel(c)
		if r != null:
			return r
	return null