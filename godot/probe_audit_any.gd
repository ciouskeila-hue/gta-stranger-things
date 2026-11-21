## Score any GLB with the same criteria as probe_weight_audit.gd, but take the
## path from the command line instead of a hard-coded table. That is what lets a
## Blender-built candidate be judged by the SAME number as the shipped asset
## before it is installed over it.
##
##   & $g --headless --path <proj> -s probe_audit_any.gd -- res://assets/people/x.glb

extends SceneTree

const BAD := 0.25


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	var args := OS.get_cmdline_user_args()
	var path := String(args[0]) if args.size() > 0 else \
		"res://assets/people/mike_fixed.glb"
	var ps := load(path) as PackedScene
	if ps == null:
		print("AUDIT %s  LOAD FAILED" % path)
		return
	var inst: Node3D = ps.instantiate()
	get_root().add_child(inst)

	var meshes: Array = []
	var sk: Skeleton3D = _walk(inst, meshes)
	if sk == null:
		print("AUDIT %s  NO SKELETON" % path)
		return

	var seg_a: Array = []
	var seg_b: Array = []
	for i in sk.get_bone_count():
		seg_a.append(sk.get_bone_global_rest(i).origin)
		seg_b.append(sk.get_bone_global_rest(i).origin)
	for i in sk.get_bone_count():
		for c in sk.get_bone_count():
			if sk.get_bone_parent(c) == i:
				seg_b[i] = sk.get_bone_global_rest(c).origin

	print("AUDIT %s  bones=%d meshes=%d" % [path, sk.get_bone_count(),
		meshes.size()])
	var total_bad := 0
	var total_verts := 0
	var per_bone := {}
	for mi in meshes:
		var m: MeshInstance3D = mi
		var skin := m.skin
		var arr := m.mesh.surface_get_arrays(0)
		var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
		if skin == null:
			continue
		var nb := skin.get_bind_count()
		total_verts += verts.size()
		for vi in verts.size():
			var p := m.transform * verts[vi]
			var best := 1e9
			var best_bone := ""
			for bi in nb:
				var bone := skin.get_bind_bone(bi)
				if bone < 0 or bone >= sk.get_bone_count():
					continue
				var nm := sk.get_bone_name(bone)
				var bidx := skin.get_bind_name(bi)
				var d := p.distance_to(_closest(p, seg_a[bone], seg_b[bone]))
				if d < best:
					best = d
					best_bone = String(nm)
			if best > BAD:
				total_bad += 1
				per_bone[best_bone] = per_bone.get(best_bone, 0) + 1
	print("AUDIT_%s bad_over_0p25=%d of %d" % [_tag(path), total_bad,
		total_verts])
	for k in per_bone:
		print("   %-22s bad=%4d" % [k, per_bone[k]])


func _tag(p: String) -> String:
	return p.get_file().get_basename()


func _closest(p: Vector3, a: Vector3, b: Vector3) -> Vector3:
	var ab := b - a
	var l2 := ab.length_squared()
	if l2 < 1e-12:
		return a
	var t := clampf((p - a).dot(ab) / l2, 0.0, 1.0)
	return a + ab * t


func _walk(n: Node, meshes: Array) -> Skeleton3D:
	var found: Skeleton3D = null
	if n is Skeleton3D:
		found = n
	if n is MeshInstance3D:
		meshes.append(n)
	for c in n.get_children():
		var sub := _walk(c, meshes)
		if found == null:
			found = sub
	return found