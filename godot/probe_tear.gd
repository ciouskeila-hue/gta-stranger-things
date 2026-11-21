extends SceneTree
## THE truth machine for the tear.
##
## Skinning by hand, vertex by vertex:
##     pos = SUM w_i * (bone_global_pose_i * bind_i) * v
## Run it twice — once with the pose the rig produces and once with the REST
## pose — and the difference per vertex is exactly the deformation. Vertices that
## travel far while their neighbours do not ARE the sail in the render, and the
## dominant bone of each one names the cause.
##
## Vertex positions in `surface_get_arrays` are in MESH space, not skeleton
## space, so they are pushed through the skin's bind matrices first. Skipping
## that step is what made the earlier weight dump read as "the hand owns the
## crotch": the two spaces differ by a scale.
##
##   & $g --path <proj> -s probe_tear.gd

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
	for id in ["mike", "hopper", "eleven", "carla"]:
		if String(_main.player.rig.rig_id) != id:
			_main.call("_swap_hero", id)
			for i in 30:
				await process_frame
		for i in 12:
			await process_frame
		_dump(id, _main.player.rig)
	quit()


func _dump(id: String, rig: Node3D) -> void:
	var sk: Skeleton3D = rig.get("skel") as Skeleton3D
	if sk == null:
		return
	print("=== %s  pose_written=%s" % [id, str(rig.get("_hold_blend"))])
	var mis: Array = []
	_collect(rig, mis)
	for mi in mis:
		var m: MeshInstance3D = mi
		if m.mesh == null or m.skin == null:
			continue
		var skin: Skin = m.skin
		var nb := skin.get_bind_count()
		var binds: Array = []
		for b in nb:
			binds.append(skin.get_bind_pose(b))
		for s in m.mesh.get_surface_count():
			var arr: Array = m.mesh.surface_get_arrays(s)
			var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
			var bones = arr[Mesh.ARRAY_BONES]
			var weights = arr[Mesh.ARRAY_WEIGHTS]
			if bones == null or weights == null or verts.size() == 0:
				continue
			var nv := verts.size()
			var stride: int = (bones as PackedInt32Array).size() / nv if nv > 0 else 4
			if stride > 8:
				stride = 4
			var rows: Array = []
			for v in nv:
				var rest := Vector3.ZERO
				var posed := Vector3.ZERO
				var wsum := 0.0
				var dom := -1
				var domw := 0.0
				for k in stride:
					var o := v * stride + k
					var bi := int(bones[o])
					var w := float(weights[o])
					if w <= 0.0:
						continue
					if bi < 0 or bi >= binds.size() or bi >= sk.get_bone_count():
						continue
					wsum += w
					if w > domw:
						domw = w
						dom = bi
					var bind: Transform3D = binds[bi]
					rest += (sk.get_bone_global_rest(bi) * bind) * verts[v] * w
					posed += (sk.get_bone_global_pose(bi) * bind) * verts[v] * w
				if wsum > 1e-4:
					rest /= wsum
					posed /= wsum
				var d := posed.distance_to(rest)
				if d < 0.06:
					continue
				rows.append({"n": sk.get_bone_name(dom) if dom >= 0 else "?",
					"w": domw, "d": d, "rest": rest, "posed": posed})
			rows.sort_custom(func(a, b): return float(a["d"]) > float(b["d"]))
			print("  mesh %s surf%d verts=%d stride=%d  %d verts moved >6cm" % [
				mi.name, s, nv, stride, rows.size()])
			for r in rows.slice(0, 10):
				var rp: Vector3 = r["rest"]
				var pp: Vector3 = r["posed"]
				print("    %-16s w=%.2f  d=%.3f  rest=(%6.3f,%6.3f,%6.3f) -> (%6.3f,%6.3f,%6.3f)" % [
					String(r["n"]), float(r["w"]), float(r["d"]),
					rp.x, rp.y, rp.z, pp.x, pp.y, pp.z])


func _collect(n: Node, out: Array) -> void:
	if n is MeshInstance3D:
		out.append(n)
	for c in n.get_children():
		_collect(c, out)