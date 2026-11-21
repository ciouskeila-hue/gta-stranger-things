extends SceneTree
## Print every bone's rest origin next to the centroid AND the bounding box of the
## flesh it owns, for the raw asset and for the rig. This is what says whether a
## bone is merely misplaced (pivot off, skin still sane) or whether the WEIGHTS are
## wrong (one bone owns flesh all over the body). Both produce the same wings when
## a limb rotates, and they need completely different repairs.
##
##   & $g --path <proj> -s probe_ownership.gd mike_real

const MODELS := {
	"mike_real": "res://assets/people/mike_real.glb",
	"mike_fixed": "res://assets/people/mike_fixed.glb",
	"mike": "res://assets/people/mike.glb",
	"hopper": "res://assets/people/eric.glb",
}
const OUT := "res://shots/own"

var _who := "mike_real"


func _initialize() -> void:
	if OS.get_cmdline_user_args().size() > 0:
		_who = String(OS.get_cmdline_user_args()[0])
	await _run()
	quit()


func _run() -> void:
	var inst: Node3D = (load(String(MODELS[_who])) as PackedScene).instantiate()
	get_root().add_child(inst)
	for i in 4:
		await process_frame
	var sk := _skel(inst)
	var mis: Array = []
	_meshes(inst, mis)
	print("=== %s  bones=%d  mesh instances=%d" % [_who, sk.get_bone_count(), mis.size()])
	sk.reset_bone_poses()
	var counts := {}
	var centroids := {}
	var los := {}
	var his := {}
	for mi in mis:
		var m: MeshInstance3D = mi
		if m.skin == null or m.mesh == null:
			print("  (no skin) %s" % m.name)
			continue
		var skel := m.get_node_or_null(m.skeleton) as Skeleton3D
		if skel == null:
			skel = sk
		for si in m.mesh.get_surface_count():
			var arr: Array = m.mesh.surface_get_arrays(si)
			var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
			if verts.size() == 0:
				continue
			var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
			var weights: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
			if bones.size() != verts.size() * 4:
				print("  surface %d of %s: bones %d vs verts %d  (non-4 stride!)" % [
					si, m.name, bones.size(), verts.size()])
				continue
			var nb := m.skin.get_bind_count()
			print("  surface %d of %s: verts=%d bones=%d weights=%d binds=%d fmt=%d" % [
				si, m.name, verts.size(), bones.size(), weights.size(), nb,
				m.mesh.surface_get_format(si)])
			for v in verts.size():
				for k in 4:
					var bi := int(bones[v * 4 + k])
					var w := float(weights[v * 4 + k])
					if w <= 0.0 or bi < 0 or bi >= nb:
						continue
					var nm := String(m.skin.get_bind_name(bi))
					counts[nm] = int(counts.get(nm, 0)) + 1
					centroids[nm] = (centroids.get(nm, Vector3.ZERO) as Vector3) + verts[v] * w
					los[nm] = (los.get(nm, Vector3(1e9, 1e9, 1e9)) as Vector3).min(verts[v])
					his[nm] = (his.get(nm, Vector3(-1e9, -1e9, -1e9)) as Vector3).max(verts[v])
	var rows: Array = []
	for nm in centroids:
		var n := int(counts[nm])
		if n == 0:
			continue
		var bi := sk.find_bone(String(nm))
		var org := Vector3.ZERO
		var has_bone := bi >= 0
		if has_bone:
			org = sk.get_bone_global_rest(bi).origin
		var c: Vector3 = (centroids[nm] as Vector3) / float(n)
		rows.append([float(n), String(nm), org, c, los[nm] as Vector3, his[nm] as Vector3,
			has_bone])
	rows.sort_custom(func(x, y): return float(x[0]) > float(y[0]))
	print("  bone                 ownv   origin                 centroid               y-span of flesh")
	for r in rows.slice(0, 26):
		print("  %-18s %5d  %s  %s  y[%.2f,%.2f]" % [
			String(r[1]), int(r[0]), _s(r[2] as Vector3), _s(r[3] as Vector3),
			float((r[4] as Vector3).y), float((r[5] as Vector3).y)])
	quit()


func _s(v: Vector3) -> String:
	return "(%.3f %.3f %.3f)" % [v.x, v.y, v.z]


func _meshes(n: Node, out: Array) -> void:
	if n is MeshInstance3D:
		out.append(n)
	for c in n.get_children():
		_meshes(c, out)


func _skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _skel(c)
		if r:
			return r
	return null