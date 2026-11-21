extends SceneTree
## For each vertex: what bone does the ASSET say dominates it, and what bone is
## actually nearest to it? If those agree on essentially every vertex, the weights
## are a sensible nearest-bone field with a joint blend, and any repair must
## preserve them. If they disagree on a large fraction, the field is unusable —
## which is the only conclusion that justifies discarding it and re-skinning.
##
## Also reports, per bone, the fraction of its owned weight that sits on flesh
## further than 0.20 m from its own segment, so a single number per bone says
## "this bone owns flesh that is nowhere near it".
##
##   & $g --path <proj> -s probe_nearest_agree.gd mike_fixed

const MODELS := {
	"mike_fixed": "res://assets/people/mike_fixed.glb",
	"hopper": "res://assets/people/eric.glb",
	"carla": "res://assets/people/carla.glb",
	"eleven": "res://assets/people/claudia.glb",
}

var _who := "mike_fixed"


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
	var mi := _mesh(inst)
	sk.reset_bone_poses()
	var arr: Array = mi.mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
	var weights: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
	var nb := mi.skin.get_bind_count()
	# Rest segment per bind, in mesh space: origin -> child origin. Binds resolve to
	# skeleton bones by name; a bind with no child gets a short stub.
	var seg_a: Array = []
	var seg_b: Array = []
	var names: Array = []
	for b in nb:
		var nm := String(mi.skin.get_bind_name(b))
		names.append(nm)
		var si := sk.find_bone(nm)
		var a := Vector3.ZERO
		if si >= 0:
			a = sk.get_bone_global_rest(si).origin
		else:
			a = mi.skin.get_bind_pose(b).affine_inverse().origin
		var e := a
		if si >= 0:
			for c in sk.get_bone_count():
				if sk.get_bone_parent(c) == si:
					var d := sk.get_bone_global_rest(c).origin - a
					if d.length() > 1e-4:
						e = sk.get_bone_global_rest(c).origin
					break
		if e.distance_to(a) < 1e-4:
			e = a + Vector3(0, -0.06, 0)
		seg_a.append(a)
		seg_b.append(e)
	var agree := 0
	var disagree := 0
	var rows: Array = []
	var far_owner := {}
	var far_total := {}
	for v in verts.size():
		var p := verts[v]
		var dmin := 1e9
		var near := -1
		var dom := -1
		var dw := 0.0
		for b in nb:
			var d := _seg(p, seg_a[b] as Vector3, seg_b[b] as Vector3)
			if d < dmin:
				dmin = d
				near = b
		for k in 4:
			var o := v * 4 + k
			if o >= bones.size():
				break
			var bi := int(bones[o])
			var w := float(weights[o])
			if w <= 0.0 or bi < 0 or bi >= nb:
				continue
			if w > dw:
				dw = w
				dom = bi
			var d2 := _seg(p, seg_a[bi] as Vector3, seg_b[bi] as Vector3)
			far_total[names[bi]] = float(far_total.get(names[bi], 0.0)) + w
			if d2 > 0.20:
				far_owner[names[bi]] = float(far_owner.get(names[bi], 0.0)) + w
		if near == dom:
			agree += 1
		else:
			disagree += 1
			if rows.size() < 300000:
				rows.append([dmin, String(names[dom]) if dom >= 0 else "?",
					String(names[near]), p, dw])
	print("=== %s  verts=%d binds=%d" % [_who, verts.size(), nb])
	print("  dominant bone == nearest bone: %d  (%5.2f%%)   disagree: %d" % [
		agree, 100.0 * float(agree) / float(verts.size()), disagree])
	var keys := far_total.keys()
	keys.sort_custom(func(a, b): return float(far_owner.get(a, 0.0)) > float(far_owner.get(b, 0.0)))
	print("  weight share sitting >0.20 m from the owning bone:")
	for k in keys.slice(0, 10):
		var t := float(far_total[k])
		var f := float(far_owner.get(k, 0.0))
		print("    %-14s %5.1f%%  (%.1f of %.1f)" % [String(k), 100.0 * f / maxf(t, 1e-6), f, t])
	var bg := {}
	for r in rows:
		var key := "%s<-%s" % [String(r[1]), String(r[2])]
		bg[key] = int(bg.get(key, 0)) + 1
	var ks := bg.keys()
	ks.sort_custom(func(a, b): return int(bg[a]) > int(bg[b]))
	print("  worst disagreements (asset dominant <- actually nearest):")
	for k in ks.slice(0, 12):
		print("    %-30s %d verts" % [String(k), int(bg[k])])
	quit()


func _seg(p: Vector3, a: Vector3, b: Vector3) -> float:
	var ab := b - a
	var l2 := ab.length_squared()
	if l2 < 1e-9:
		return p.distance_to(a)
	var t := clampf((p - a).dot(ab) / l2, 0.0, 1.0)
	return p.distance_to(a + ab * t)


func _skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _skel(c)
		if r:
			return r
	return null


func _mesh(n: Node) -> MeshInstance3D:
	if n is MeshInstance3D and n.skin != null:
		return n
	for c in n.get_children():
		var r := _mesh(c)
		if r:
			return r
	return null