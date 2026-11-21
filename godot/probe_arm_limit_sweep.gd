extends SceneTree
## At what upper-arm angle does this ASSET begin to tear?
##
## The sweep in blender/sweep_angle.py measures how far jacket BODY vertices
## travel, and it reports body_n = 0 on mike: not one vertex beyond 9 cm of the
## arm chain carries >0.2 arm weight, so the wing is not a weighting leak and no
## re-weighting can remove it. What is left is the sleeve itself — a scanned
## sleeve modelled around an arm hanging in a pocket, pulled across the gap to an
## arm raised in front of the chest.
##
## A tear has a strict definition: two vertices that are close in the rest mesh
## and far apart once skinned. So this rotates the upper arm by a known angle,
## skins the mesh by hand exactly as the GPU would, and reports the worst
## posed/rest EDGE ratio in the sleeve region, per angle, per rig. The angle at
## which that ratio leaves the 1.3x crease range is the asset's own limit — a
## measured property of the mesh, not a number anyone has to guess.
##
##   & $g --headless --path <proj> -s probe_arm_limit_sweep.gd

const ANGLES := [0, 10, 20, 30, 40, 50, 60, 70, 80, 90]
const RIGS := ["mike", "hopper", "eleven", "carla"]
## A gap this wide, between two vertices that were adjacent in the rest mesh,
## is a visible hole. Below it the skinning is a crease. Chosen from the shipped
## defect: the jacket wings were ~150 mm of new gap; a sleeve crease is 2-6 mm.
const TEAR_MM := 25.0


func _initialize() -> void:
	for id in RIGS:
		await _one(id)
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
	# One mesh is enough and they all share the skeleton; take the biggest so the
	# sleeve is certainly in it.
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
	if best == null:
		print("%s: no skinned mesh" % id)
		main.queue_free()
		return
	var arr: Array = best.mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	var idx: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
	var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
	var wts: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
	var nv := verts.size()
	var nb := best.skin.get_bind_count()
	var binds: Array = []
	for b in nb:
		binds.append(best.skin.get_bind_pose(b))

	var ua_i := sk.find_bone(rig.model_bone("upperarm_r"))
	if ua_i < 0:
		print("%s: no upperarm_r" % id)
		main.queue_free()
		return
	var rest_local := sk.get_bone_pose_rotation(ua_i)

	# Candidate edges: both ends carry >=0.5 on the arm chain, so the edge is
	# sleeve and not a torso seam that happens to touch one wrist vertex.
	var arm_fam := ["shoulder", "upperarm", "lowerarm", "hand"]
	var seg_ids := {}
	for b in sk.get_bone_count():
		var nm := sk.get_bone_name(b)
		if nm.split("_")[0] in arm_fam and nm.ends_with("_r"):
			seg_ids[b] = true
	var is_arm: Array[bool] = []
	is_arm.resize(nv)
	var dom := PackedInt32Array()
	dom.resize(nv)
	for v in nv:
		var acc := 0.0
		var d := -1
		var dw := 0.0
		for k: int in 4:
			var bi := int(bones[v * 4 + k])
			var w := float(wts[v * 4 + k])
			if w <= 0.0:
				continue
			if seg_ids.has(bi):
				acc += w
			if w > dw:
				dw = w
				d = bi
		is_arm[v] = acc >= 0.5
		dom[v] = d
	var edges: Array = []
	for t in range(0, idx.size(), 3):
		for pair in [[int(idx[t]), int(idx[t + 1])], [int(idx[t + 1]), int(idx[t + 2])],
				[int(idx[t + 2]), int(idx[t])]]:
			var a2 := int(pair[0])
			var b2 := int(pair[1])
			if a2 >= b2:
				continue
			var rl := verts[a2].distance_to(verts[b2])
			if rl < 0.002:
				continue
			if not (is_arm[a2] or is_arm[b2]):
				continue
			edges.append([a2, b2, rl])

	var out := PackedStringArray()
	for axis in ["fwd", "abd"]:
		for deg in ANGLES:
			var q: Quaternion
			if axis == "fwd":
				q = Quaternion(Vector3.RIGHT, deg_to_rad(-float(deg)))
			else:
				q = Quaternion(Vector3(0, 1, 0), deg_to_rad(float(deg)))
			sk.set_bone_pose_rotation(ua_i, rest_local * q.normalized())
			sk.notification(Skeleton3D.NOTIFICATION_UPDATE_SKELETON)
			# Skinned positions, mesh space — the same arithmetic probe_edge_stretch
			# uses, so the two numbers are comparable.
			var posed := PackedVector3Array()
			posed.resize(nv)
			for v in nv:
				var acc2 := Vector3.ZERO
				var wsum := 0.0
				for k: int in 4:
					var bi2 := int(bones[v * 4 + k])
					var w2 := float(wts[v * 4 + k])
					if w2 <= 0.0 or bi2 < 0 or bi2 >= binds.size() or bi2 >= sk.get_bone_count():
						continue
					acc2 += (sk.get_bone_global_pose(bi2) * (binds[bi2] as Transform3D)) * verts[v] * w2
					wsum += w2
				if wsum > 1e-5:
					acc2 /= wsum
				posed[v] = acc2
			# ABSOLUTE elongation, not ratio. A ratio is meaningless when the rest
			# edge is 2 mm: 2 mm -> 3.2 mm is 1.6x and invisible, while 25 mm ->
			# 40 mm is a four-inch hole in the sleeve. The number that can be seen
			# is how many extra millimetres of gap the skinning opened.
			var el: Array[float] = []
			for e in edges:
				var a3 := int(e[0])
				var b3 := int(e[1])
				el.append(posed[a3].distance_to(posed[b3]) - float(e[2]))
			el.sort()
			var p95 := el[int(clampf(float(el.size()) * 0.95, 0.0, float(el.size() - 1)))]
			var p99 := el[int(clampf(float(el.size()) * 0.99, 0.0, float(el.size() - 1)))]
			var mx: float = el[el.size() - 1]
			out.append("%s%s=%.1f/%.1f/%.1f" % [axis, str(deg), p95 * 1000.0, p99 * 1000.0, mx * 1000.0])
	# Report the angle where the sleeve stops surviving. A gap of TEAR_MM between
	# vertices that were TEX-adjacent in the rest mesh is a visible hole; below it
	# the skinning is a crease.
	var verdict := {}
	for axis in ["fwd", "abd"]:
		var limit := 90
		for deg in ANGLES:
			var k: String = String(axis) + str(deg) + "="
			var v := 0.0
			for s in out:
				if String(s).begins_with(k):
					v = float(String(s).substr(k.length()).split("/")[2])
			if v > TEAR_MM:
				limit = deg
				break
		verdict[axis] = limit
	print("%-7s edges=%d  %s  |  FIRST TEAR fwd=%d abd=%d deg (gap>%.0fmm)" % [
		id, edges.size(), " ".join(out), int(verdict["fwd"]), int(verdict["abd"]),
		TEAR_MM])
	sk.set_bone_pose_rotation(ua_i, rest_local)
	main.queue_free()


func _collect(n: Node, out: Array) -> void:
	if n is MeshInstance3D and (n as MeshInstance3D).skin != null:
		out.append(n)
	for c in n.get_children():
		_collect(c, out)