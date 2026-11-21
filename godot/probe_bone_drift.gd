extends SceneTree
## Which BONES are being driven away from their rest pose, and by how far?
##
## The rig renders show a flat sheet of denim stretched from the hip to the knee
## on mike and a claw-shaped arm on hopper. A tear like that is a bone sitting
## somewhere the mesh does not expect, so the skinning stretches between its two
## real neighbours. This probe lists every bone whose animated global pose differs
## from its global REST pose, in metres, worst first.
##
##   & $g --path <proj> -s probe_bone_drift.gd

const IDS := ["mike", "hopper", "eleven", "carla"]

var _main: Node3D


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	_main = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	get_root().add_child(_main)
	for i in 40:
		await process_frame
	_main.call("freeze_quality", 0.5, 2)
	for id in IDS:
		if String(_main.player.rig.rig_id) != id:
			_main.call("_swap_hero", id)
			for i in 30:
				await process_frame
		var rig: Node3D = _main.player.rig
		# Let main's own loop pick whatever idle it wants, exactly as in play.
		for i in 45:
			await process_frame
		_dump(id, rig)
	quit()


func _dump(id: String, rig: Node3D) -> void:
	var sk: Skeleton3D = rig.get("skel") as Skeleton3D
	if sk == null:
		print("%s: no skeleton" % id)
		return
	var n := sk.get_bone_count()
	print("=== %s  bones=%d  mc_action=%s  mc_blend=%.3f  want=%.3f  scale=%.3f" % [
		id, n, String(rig.get("mocap_action")), float(rig.get("_mc_blend")),
		float(rig.get("_mc_want_blend")), float(rig.get("_mc_weight_scale"))])
	var rows: Array = []
	for i in n:
		var pose := sk.get_bone_global_pose(i)
		var rest := sk.get_bone_global_rest(i)
		var dp := pose.origin.distance_to(rest.origin)
		# Rotation drift, folded short-way so a q/-q pair does not read as 360.
		var q := (pose.basis.get_rotation_quaternion()
			* rest.basis.get_rotation_quaternion().inverse())
		if q.w < 0.0:
			q = Quaternion(-q.x, -q.y, -q.z, -q.w)
		var deg := rad_to_deg(2.0 * acos(clampf(q.w, -1.0, 1.0)))
		if dp > 0.05 or deg > 55.0:
			rows.append({"n": sk.get_bone_name(i), "i": i, "d": dp, "deg": deg})
	rows.sort_custom(func(a, b): return float(a["d"]) > float(b["d"]))
	print("  %d bones drifted (pos>5cm or rot>55deg)" % rows.size())
	for r in rows.slice(0, 12):
		print("    %-22s idx=%2d  moved %.3f m  rotated %5.1f deg" % [
			String(r["n"]), int(r["i"]), float(r["d"]), float(r["deg"])])