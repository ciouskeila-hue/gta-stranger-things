extends SceneTree
## Which vertices does each arm bone own, and how far are they from it?
##
## `probe_semantic_weights.gd` rebuilt the field from surface distance and the legs
## STILL tore when the arm rotated, even though the reported "leg verts held by arm"
## fell to 92. So either the count is measuring the wrong thing, or the ownership is
## fine and the tearing comes from somewhere else. Both are checkable from the raw
## fields, so this prints, per arm bone:
##
##   - owned vertex count and the y-span of the owned flesh
##   - the distance from the bone segment to the owned centroid
##   - the 4 vertices furthest from the bone that still carry >0.4 weight to it
##
## A bone whose furthest owned vertex is 0.4 m away cannot deform anything without
## stretching it. That is the number that has to be small.
##
##   & $g --path <proj> -s probe_arm_ownership.gd [model]

const MODELS := {
	"mike_fixed": "res://assets/people/mike_fixed.glb",
	"hopper": "res://assets/people/eric.glb",
	"carla": "res://assets/people/carla.glb",
	"eleven": "res://assets/people/claudia.glb",
}

var _who := "mike_fixed"


func _initialize() -> void:
	var a := OS.get_cmdline_user_args()
	if a.size() > 0:
		_who = String(a[0])
	await _run()
	quit()


func _run() -> void:
	var inst: Node3D = (load(String(MODELS[_who])) as PackedScene).instantiate()
	get_root().add_child(inst)
	for i in 4:
		await process_frame
	var sk := _skel(inst)
	var mi := _mesh(inst)
	var arr: Array = mi.mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
	var wts: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
	var nv := verts.size()
	var nb := mi.skin.get_bind_count()
	print("=== %s authored weights  verts=%d binds=%d" % [_who, nv, nb])
	var sa := PackedVector3Array()
	var sb := PackedVector3Array()
	sa.resize(nb)
	sb.resize(nb)
	var names: Array = []
	for b in nb:
		var nm := String(mi.skin.get_bind_name(b))
		names.append(nm)
		var si := sk.find_bone(nm)
		var a2 := Vector3.ZERO
		if si >= 0:
			a2 = sk.get_bone_global_rest(si).origin
		else:
			a2 = mi.skin.get_bind_pose(b).affine_inverse().origin
		var e := a2
		if si >= 0:
			for c in sk.get_bone_count():
				if sk.get_bone_parent(c) == si:
					var d := sk.get_bone_global_rest(c).origin - a2
					if d.length() > 1e-5:
						e = sk.get_bone_global_rest(c).origin
						break
		if e.distance_to(a2) < 1e-4:
			e = a2 + Vector3(0, -0.07, 0)
		sa[b] = a2
		sb[b] = e
	for b in nb:
		var nm := String(names[b]).to_lower()
		if not (nm.contains("arm") or nm.contains("hand") or nm.contains("shoulder")):
			continue
		var cnt := 0
		var acc := Vector3.ZERO
		var lo := 1e9
		var hi := -1e9
		var worst := 0.0
		var worst_p := Vector3.ZERO
		for v in nv:
			var w := 0.0
			for k in 4:
				if int(bones[v * 4 + k]) == b:
					w += float(wts[v * 4 + k])
			if w < 0.4:
				continue
			cnt += 1
			acc += verts[v]
			lo = minf(lo, verts[v].y)
			hi = maxf(hi, verts[v].y)
			var d := _seg(verts[v], sa[b], sb[b])
			if d > worst:
				worst = d
				worst_p = verts[v]
		if cnt == 0:
			print("  %-14s owns nothing" % String(names[b]))
			continue
		var c := acc / float(cnt)
		print("  %-14s %5d verts  y[%+.3f,%+.3f]  centroid (%.3f %.3f %.3f)  bone-centroid %.3f  worst %.3f at (%.3f %.3f %.3f)" % [
			String(names[b]), cnt, lo, hi, c.x, c.y, c.z,
			_seg(c, sa[b], sb[b]), worst, worst_p.x, worst_p.y, worst_p.z])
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