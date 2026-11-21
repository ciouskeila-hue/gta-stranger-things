extends SceneTree
## WHY does one animate() tick tear the ankle?
##
## `probe_body_stage.gd` measured 0 stretched edges after `build()` and after a
## bone reset, then **200 after a single `animate()` tick at speed 0**, 178 of them
## between two vertices whose DOMINANT bone is the same (`lowerleg_l`), and the
## worst of those joins a vertex weighted `lowerleg_l 0.974` to one weighted
## `lowerleg_l 0.599 / foot_l 0.401` across a 17 mm edge. A rotation of one bone
## cannot stretch its own skin, so something is rotating the foot hard relative to
## the shin while the shin's own vertices are pinned.
##
## This prints, per rig, per tick:
##
##   the foot bone's pose rotation angle vs rest, in degrees
##   the lowerleg's, for comparison
##   the world position of the foot and ankle joints before and after
##   and the stretched-edge count after each of the first few ticks
##
## The first tick is the suspicious one: the gait is at `_gait_w ~ 0` at speed 0,
## so whatever happens there is a STARTUP value, not a walking pose.
##
##   & $g --path <proj> -s probe_ankle.gd [rig_id]

var _who := "mike_fixed"


func _initialize() -> void:
	var a := OS.get_cmdline_user_args()
	if a.size() > 0:
		_who = String(a[0])
	await _run()
	quit()


func _run() -> void:
	var main: Node3D = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	get_root().add_child(main)
	for i in 40:
		await process_frame
	main.call("freeze_quality", 0.5, 2)
	main.set_process(false)
	if String(main.player.rig.rig_id) != _who:
		main.call("_swap_hero", _who)
		for i in 16:
			await process_frame
	var rig: Node3D = main.player.rig
	rig.call("stop_mocap")
	var sk: Skeleton3D = rig.get("skel") as Skeleton3D
	for side in ["l", "r"]:
		for n in ["foot_" + String(side), "lowerleg_" + String(side),
				"upperleg_" + String(side), "ball_" + String(side)]:
			var i := sk.find_bone(String(rig.call("model_bone", n)))
			if i < 0:
				continue
			var rest := sk.get_bone_rest(i)
			var pose := sk.get_bone_pose(i)
			var d := (pose.basis * rest.basis.inverse()).get_rotation_quaternion()
			print("  rest  %-11s angle_vs_rest %6.2f deg  origin %s" % [
				n, rad_to_deg(d.get_angle()), _v(rest.origin)])
	print("--- ticks at speed 0 ---")
	for t in 6:
		rig.call("animate", 1.0 / 60.0, 0.0, false, "")
		var line := "tick %d: " % t
		for side in ["l", "r"]:
			var fi := sk.find_bone(String(rig.call("model_bone", "foot_" + String(side))))
			var li := sk.find_bone(String(rig.call("model_bone", "lowerleg_" + String(side))))
			if fi < 0:
				continue
			var fq := sk.get_bone_pose_rotation(fi)
			var rest_f := sk.get_bone_rest(fi).basis.get_rotation_quaternion()
			var ang := rad_to_deg((fq * rest_f.inverse()).get_angle())
			var lq := sk.get_bone_pose_rotation(li)
			var rest_l := sk.get_bone_rest(li).basis.get_rotation_quaternion()
			var lang := rad_to_deg((lq * rest_l.inverse()).get_angle())
			line += " foot_%s %.1fdeg lowerleg_%s %.1fdeg | " % [side, ang, side, lang]
		print("  " + line)
	# how far the mesh has stretched, per tick
	var cnt := _stretched(rig)
	print("  stretched>2x after 6 ticks: %d" % cnt)
	# Now force the foot bones back to their rest orientation and re-measure. If the
	# tears vanish, the foot pose is the owner and the fix belongs where it is set.
	for side in ["l", "r"]:
		var fi2 := sk.find_bone(String(rig.call("model_bone", "foot_" + String(side))))
		if fi2 >= 0:
			sk.set_bone_pose_rotation(fi2, sk.get_bone_rest(fi2).basis.get_rotation_quaternion())
	for i in 2:
		await process_frame
	print("  stretched>2x with foot restored to rest: %d" % _stretched(rig))
	quit()


func _stretched(rig: Node3D) -> int:
	var sk: Skeleton3D = rig.skel
	var meshes: Array = []
	_collect(rig, meshes)
	var n := 0
	for mi in meshes:
		var m: MeshInstance3D = mi
		if m.mesh == null or m.skin == null:
			continue
		var arr: Array = m.mesh.surface_get_arrays(0)
		var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
		var idx: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
		var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
		var wts: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
		var nb := m.skin.get_bind_count()
		var posed := PackedVector3Array()
		posed.resize(verts.size())
		for v in verts.size():
			var acc := Vector3.ZERO
			var ws := 0.0
			for k in 4:
				var bi := int(bones[v * 4 + k])
				var w := float(wts[v * 4 + k])
				if w <= 0.0 or bi < 0 or bi >= nb or bi >= sk.get_bone_count():
					continue
				acc += (sk.get_bone_global_pose(bi) * m.skin.get_bind_pose(bi)) * verts[v] * w
				ws += w
			posed[v] = acc / ws if ws > 1e-5 else acc
		for t in range(0, idx.size(), 3):
			for pair in [[int(idx[t]), int(idx[t + 1])], [int(idx[t + 1]), int(idx[t + 2])],
					[int(idx[t + 2]), int(idx[t])]]:
				var a := int(pair[0])
				var b := int(pair[1])
				var rl := verts[a].distance_to(verts[b])
				if rl < 1e-5:
					continue
				if posed[a].distance_to(posed[b]) / rl >= 2.0:
					n += 1
	return n


func _v(p: Vector3) -> String:
	return "(%.3f %.3f %.3f)" % [p.x, p.y, p.z]


func _collect(n: Node, out: Array) -> void:
	if n is MeshInstance3D and (n as MeshInstance3D).skin != null:
		out.append(n)
	for c in n.get_children():
		_collect(c, out)