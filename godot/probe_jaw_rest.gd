extends SceneTree
## Is the mouth tear the jaw driver, or the mesh's own lip seam?
##
## carla and hopper both tear at rest, not just while speaking, and both peak on a
## MOUTH bone. Two very different causes give the same symptom:
##   1. the jaw is rotating when it should not, pulling the lower lip off the upper
##      (a rig bug, and it would show as a large posed-vs-rest jaw angle);
##   2. the lips are modelled as a closed seam with coincident vertices, so the
##      tiniest opening is a huge stretch ratio over a near-zero rest edge (an
##      artefact of the metric, not a visible hole).
## The numbers that separate them: jaw rotation in degrees at rest, the rest edge
## length at the worst tear, and the ABSOLUTE gap it opens.
##
##   & $g --path <proj> -s probe_jaw_rest.gd

const IDS := ["hopper", "carla", "mike", "eleven"]
const DT := 1.0 / 60.0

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
	_main.set_process(false)
	var combat = _main.get("combat")
	if combat != null:
		combat.set("weapon", null)
	for id in IDS:
		if String(_main.player.rig.rig_id) != id:
			_main.call("_swap_hero", id)
			for i in 10:
				await process_frame
		var rig: Node3D = _main.player.rig
		rig.call("stop_mocap")
		for i in 90:
			rig.call("animate", DT, 0.0, false, "")
			await process_frame
		_report(id, rig, "rest")
		for i in 40:
			rig.call("animate", DT, 0.0, true, "explain")
			await process_frame
		_report(id, rig, "speaking")
	quit()


func _report(id: String, rig: Node3D, label: String) -> void:
	var sk: Skeleton3D = rig.get("skel") as Skeleton3D
	var jaw := sk.find_bone("jaw")
	var jl := sk.find_bone("jaw_lower")
	if jl < 0:
		jl = sk.find_bone("lower_jaw")
	var line := "%-8s %-9s" % [id, label]
	for nm in ["jaw", "jaw_lower", "mouth_l", "mouth_r", "jaw_end"]:
		var i := sk.find_bone(nm)
		if i < 0:
			continue
		var rest := sk.get_bone_global_rest(i).basis
		var now := sk.get_bone_global_pose(i).basis
		var q := (now * rest.inverse()).get_rotation_quaternion()
		line += "  %s %.1fdeg" % [nm, rad_to_deg(q.get_angle())]
	print(line)
	# The worst edge, with its REST length printed this time: a near-zero rest
	# length is the artifact, a normal one is a real hole.
	var meshes: Array = []
	_collect(rig, meshes)
	var worst := 0.0
	var worst_gap := 0.0
	var worst_rest := 0.0
	for mi in meshes:
		var m: MeshInstance3D = mi
		if m.mesh == null or m.skin == null:
			continue
		var arr: Array = m.mesh.surface_get_arrays(0)
		var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
		var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
		var weights: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
		var idx: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
		var nv := verts.size()
		var rp := PackedVector3Array()
		var pp := PackedVector3Array()
		rp.resize(nv)
		pp.resize(nv)
		for v in nv:
			var r := Vector3.ZERO
			var q2 := Vector3.ZERO
			var ws := 0.0
			for k in 4:
				var o := v * 4 + k
				if o >= bones.size():
					break
				var bi := int(bones[o])
				var w := float(weights[o])
				if w <= 0.0 or bi < 0 or bi >= sk.get_bone_count() \
						or bi >= m.skin.get_bind_count():
					continue
				ws += w
				var bind := m.skin.get_bind_pose(bi)
				r += (sk.get_bone_global_rest(bi) * bind) * verts[v] * w
				q2 += (sk.get_bone_global_pose(bi) * bind) * verts[v] * w
			if ws > 1e-4:
				r /= ws
				q2 /= ws
			rp[v] = r
			pp[v] = q2
		var seen := {}
		var i := 0
		while i + 2 < idx.size():
			for pr in [[idx[i], idx[i + 1]], [idx[i + 1], idx[i + 2]],
					[idx[i + 2], idx[i]]]:
				var a := int(pr[0])
				var b := int(pr[1])
				if a < 0 or b < 0 or a >= nv or b >= nv:
					continue
				var key := mini(a, b) * 100000 + maxi(a, b)
				if seen.has(key):
					continue
				seen[key] = true
				var rr := rp[a].distance_to(rp[b])
				if rr < 1e-4:
					continue
				var gap := pp[a].distance_to(pp[b])
				var ratio := gap / rr
				if ratio > worst:
					worst = ratio
					worst_gap = gap
					worst_rest = rr
			i += 3
	print("         worst edge: ratio %.1fx  rest %.5f m -> posed %.5f m (gap %.4f m)" % [
		worst, worst_rest, worst_rest + worst_gap - worst_rest, worst_gap])


func _collect(n: Node, out: Array) -> void:
	if n is MeshInstance3D:
		out.append(n)
	for c in n.get_children():
		_collect(c, out)