extends SceneTree
## Identity check for the skinning arithmetic used by probe_arm_limit_sweep.
##
## A skinning formula is only trustworthy if, at the REST pose, it reproduces the
## rest mesh exactly. If it does not, every number it reports is a property of the
## bug and not of the asset — which is exactly how six rounds of "re-weighting"
## were spent on the wrong thing earlier in this project.

func _initialize() -> void:
	await _one("mike")
	quit()


func _one(id: String) -> void:
	var main: Node3D = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	get_root().add_child(main)
	for i in 30:
		await process_frame
	main.set_process(false)
	if String(main.player.rig.rig_id) != id:
		main.call("_swap_hero", id)
		for i in 12:
			await process_frame
	var rig: Node3D = main.player.rig
	var sk: Skeleton3D = rig.get("skel") as Skeleton3D
	var meshes: Array = []
	_collect(rig, meshes)
	var best: MeshInstance3D = null
	var best_n := 0
	for mi in meshes:
		var m: MeshInstance3D = mi
		if m.mesh == null or m.skin == null:
			continue
		var n := (m.mesh.surface_get_arrays(0)[Mesh.ARRAY_VERTEX] as PackedVector3Array).size()
		if n > best_n:
			best_n = n
			best = m
	print("%s: mesh=%s  mesh_xform=%s" % [id, best.name, str(best.global_transform)])
	print("  skeleton_xform=%s" % str(sk.global_transform))
	print("  mesh parent=%s" % str(best.get_parent().name))
	var arr: Array = best.mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
	var wts: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
	var nb := best.skin.get_bind_count()
	var binds: Array = []
	for b in nb:
		binds.append(best.skin.get_bind_pose(b))
	print("  bind_count=%d  skeleton_bones=%d" % [nb, sk.get_bone_count()])
	# Worst identity error over all vertices: |sum(w * pose*bind*v) - v|.
	var worst := 0.0
	var worst_v := -1
	var worst_p := Vector3.ZERO
	for v in verts.size():
		var acc := Vector3.ZERO
		var wsum := 0.0
		for k: int in 4:
			var bi := int(bones[v * 4 + k])
			var w := float(wts[v * 4 + k])
			if w <= 0.0 or bi < 0 or bi >= binds.size() or bi >= sk.get_bone_count():
				continue
			acc += (sk.get_bone_global_pose(bi) * (binds[bi] as Transform3D)) * verts[v] * w
			wsum += w
		if wsum > 1e-5:
			acc /= wsum
		var e := acc.distance_to(verts[v])
		if e > worst:
			worst = e
			worst_v = v
			worst_p = acc
	print("  identity error: worst=%.4f m at vertex %d  rest=%s posed=%s" % [
		worst, worst_v, str(verts[worst_v]), str(worst_p)])
	# Is the skeleton actually at rest? Compare every bone pose rotation to identity.
	var worst_rot := 0.0
	var worst_bone := ""
	for b in sk.get_bone_count():
		var q := sk.get_bone_pose_rotation(b)
		var a: float = rad_to_deg(q.get_angle())
		if a > worst_rot:
			worst_rot = a
			worst_bone = sk.get_bone_name(b)
	print("  worst bone pose rotation from identity: %.2f deg (%s)" % [worst_rot, worst_bone])
	main.queue_free()


func _collect(n: Node, out: Array) -> void:
	if n is MeshInstance3D and (n as MeshInstance3D).skin != null:
		out.append(n)
	for c in n.get_children():
		_collect(c, out)