extends SceneTree
## Which EDGES actually open a gap in the rendered pose?
##
## Everything upstream measures vertices, and a vertex moving a long way is not a
## tear — a whole limb moves. A tear is two vertices that are close in the rest mesh
## and far apart once skinned, i.e. an EDGE whose length multiplies. `probe_tear.gd`
## ranked by displacement and its top hits were all legitimate limb motion, which is
## why six rounds of re-weighting kept "fixing" the wrong thing.
##
## The torso/hip camera in `shots/_zoom/legs_zoom.png` shows the real defect: a
## white slit down the outside of each shin. So this scores every edge of the
## skinned mesh as posed_length / rest_length, in the pose the GAME is in, and
## prints the worst offenders with the vertices' rest positions and their dominant
## bones. A ratio of 3x is a hole; 1.3x is a normal crease.
##
##   & $g --path <proj> -s probe_edge_stretch.gd [rig_id] [frames]

var _who := "mike_fixed"
var _frames := 30


func _initialize() -> void:
	var a := OS.get_cmdline_user_args()
	if a.size() > 0:
		_who = String(a[0])
	if a.size() > 1:
		_frames = int(String(a[1]))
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
	for i in _frames:
		rig.call("animate", 1.0 / 60.0, 0.0, false, "")
	var sk: Skeleton3D = rig.get("skel") as Skeleton3D
	var meshes: Array = []
	_collect(rig, meshes)
	for mi in meshes:
		var m: MeshInstance3D = mi
		if m.mesh == null or m.skin == null:
			continue
		var arr: Array = m.mesh.surface_get_arrays(0)
		var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
		var idx: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
		var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
		var wts: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
		var nv := verts.size()
		var nb := m.skin.get_bind_count()
		var binds: Array = []
		for b in nb:
			binds.append(m.skin.get_bind_pose(b))
		# skinned position per vertex, mesh space
		var posed := PackedVector3Array()
		posed.resize(nv)
		var dom := PackedInt32Array()
		dom.resize(nv)
		for v in nv:
			var acc := Vector3.ZERO
			var wsum := 0.0
			var d := -1
			var dw := 0.0
			for k in 4:
				var bi := int(bones[v * 4 + k])
				var w := float(wts[v * 4 + k])
				if w <= 0.0 or bi < 0 or bi >= binds.size() or bi >= sk.get_bone_count():
					continue
				acc += (sk.get_bone_global_pose(bi) * (binds[bi] as Transform3D)) * verts[v] * w
				wsum += w
				if w > dw:
					dw = w
					d = bi
			if wsum > 1e-5:
				acc /= wsum
			posed[v] = acc
			dom[v] = d
		var rows: Array = []
		var over := 0
		for t in range(0, idx.size(), 3):
			for pair in [[int(idx[t]), int(idx[t + 1])], [int(idx[t + 1]), int(idx[t + 2])],
					[int(idx[t + 2]), int(idx[t])]]:
				var a2 := int(pair[0])
				var b2 := int(pair[1])
				var rl := verts[a2].distance_to(verts[b2])
				if rl < 1e-5:
					continue
				var pl := posed[a2].distance_to(posed[b2])
				var ratio := pl / rl
				if ratio < 2.0:
					continue
				over += 1
				rows.append([ratio, a2, b2, rl, pl])
		rows.sort_custom(func(x, y): return float(x[0]) > float(y[0]))
		print("=== %s  verts=%d  edges stretched >2x: %d" % [_who, nv, over])
		var top := 0
		for r in rows.slice(0, 14):
			var a2 := int(r[1])
			var b2 := int(r[2])
			print("  x%.1f  rest %.4f -> posed %.4f   A(%.3f %.3f %.3f) %s   B(%.3f %.3f %.3f) %s" % [
				float(r[0]), float(r[3]), float(r[4]),
				verts[a2].x, verts[a2].y, verts[a2].z,
				sk.get_bone_name(dom[a2]) if dom[a2] >= 0 else "?",
				verts[b2].x, verts[b2].y, verts[b2].z,
				sk.get_bone_name(dom[b2]) if dom[b2] >= 0 else "?"])
			top += 1
		# where are the stretched edges, by rest height
		var band := PackedInt32Array()
		band.resize(15)
		for r in rows:
			var y := (verts[int(r[1])].y + verts[int(r[2])].y) * 0.5
			band[clampi(int(y / 0.1), 0, 14)] += 1
		var s := ""
		for i in 15:
			s += "%d " % band[i]
		print("  stretched edges by rest y (0.1 m bands from 0.0): " + s)
	quit()


func _collect(n: Node, out: Array) -> void:
	if n is MeshInstance3D and (n as MeshInstance3D).skin != null:
		out.append(n)
	for c in n.get_children():
		_collect(c, out)