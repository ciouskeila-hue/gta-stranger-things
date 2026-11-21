extends SceneTree
## Where exactly are the stray arm influences, and is there a clean numerical gate
## between them and the legitimate sleeve/shoulder ones?
##
## The raw GLB, arms untouched. For each of the four arm chains, every vertex that
## carries any weight from it is dumped as: distance to that bone's rest segment,
## the vertex's height, and the weight. Sorted by distance, with a count per
## 0.05 m ring — a bimodal histogram (sleeve near, waist far) is what would let a
## threshold split them; a unimodal one says no threshold can, and the repair has
## to use something other than distance.
##
##   & $g --path <proj> -s probe_arm_dist.gd mike

const MODELS := {
	"mike": "res://assets/people/mike_fixed.glb",
	"hopper": "res://assets/people/eric.glb",
	"carla": "res://assets/people/carla.glb",
	"eleven": "res://assets/people/claudia.glb",
}

var _who := "mike"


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
	var arr: Array = mi.mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
	var weights: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
	var nb := mi.skin.get_bind_count()
	sk.reset_bone_poses()
	print("=== %s  verts=%d binds=%d height=%.3f" % [
		_who, verts.size(), nb, _top(verts)])
	var arms := {}
	for b in nb:
		var nm := String(mi.skin.get_bind_name(b))
		var low := nm.to_lower()
		if low.contains("hand") or low.contains("lowerarm") or low.contains("forearm") \
				or low.contains("upperarm") or low.contains("shoulder"):
			arms[b] = nm
	# Rest segment for each arm bind: its origin to its child's origin.
	for b in arms:
		var nm := String(arms[b])
		var bi := sk.find_bone(nm)
		if bi < 0:
			for c in sk.get_bone_count():
				if String(sk.get_bone_name(c)) == nm:
					bi = c
					break
		if bi < 0:
			print("  %s: not in skeleton" % nm)
			continue
		var a := sk.get_bone_global_rest(bi).origin
		var bpos := a + _dir_of(sk, bi) * 0.12
		var rings := {}
		var rows: Array = []
		var total := 0
		for v in verts.size():
			var w := 0.0
			for k in 4:
				var o := v * 4 + k
				if o >= bones.size():
					break
				if int(bones[o]) == b:
					w = float(weights[o])
					break
			if w <= 0.0:
				continue
			total += 1
			var p := verts[v]
			var d := _seg(p, a, bpos)
			var ring := int(floor(d / 0.05))
			rings[ring] = int(rings.get(ring, 0)) + 1
			if rows.size() < 4000:
				rows.append([d, p.y, w, p.x, p.z])
		rows.sort_custom(func(x, y): return float(x[0]) > float(y[0]))
		print("  --- bind %d %s  origin %s  owned verts %d" % [
			b, nm, _s(a), total])
		var ks := rings.keys()
		ks.sort()
		var parts: Array = []
		for r in ks:
			parts.append("%.2fm=%d" % [float(r) * 0.05, int(rings[r])])
		print("      dist rings: " + " ".join(parts))
		for r in rows.slice(0, 6):
			print("      far: d=%.3f y=%.2f w=%.2f x=%.2f z=%.2f" % [
				float(r[0]), float(r[1]), float(r[2]), float(r[3]), float(r[4])])
	quit()


func _top(verts: PackedVector3Array) -> float:
	var t := 0.0
	for v in verts:
		t = maxf(t, v.y)
	return t


func _dir_of(sk: Skeleton3D, bi: int) -> Vector3:
	for c in sk.get_bone_count():
		if sk.get_bone_parent(c) == bi:
			var d := sk.get_bone_global_rest(c).origin - sk.get_bone_global_rest(bi).origin
			if d.length() > 1e-4:
				return d.normalized()
	var d2 := sk.get_bone_global_rest(bi).origin - sk.get_bone_global_rest(
		sk.get_bone_parent(bi)).origin if sk.get_bone_parent(bi) >= 0 else Vector3.DOWN
	return d2.normalized() if d2.length() > 1e-4 else Vector3(0, -1, 0)


func _seg(p: Vector3, a: Vector3, b: Vector3) -> float:
	var ab := b - a
	var l2 := ab.length_squared()
	if l2 < 1e-9:
		return p.distance_to(a)
	var t := clampf((p - a).dot(ab) / l2, 0.0, 1.0)
	return p.distance_to(a + ab * t)


func _s(v: Vector3) -> String:
	return "(%.3f %.3f %.3f)" % [v.x, v.y, v.z]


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