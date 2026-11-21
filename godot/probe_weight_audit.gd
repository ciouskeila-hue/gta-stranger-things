extends SceneTree
## THE weight audit: for every bone, how far is the geometry it OWNS from the
## bone itself?
##
## A vertex belongs to a bone if it lies along that bone. Distance from the
## vertex to the bone's own rest segment is the only test that says so without a
## picture, and it is what automatic weighting is supposed to bound. Anything
## beyond ~0.25 m on a 1.8 m body is a vertex bound to the wrong bone, and it is
## exactly those vertices that stretch into a sail as soon as the bone moves.
##
## Prints the worst offenders per bone, and a per-model total, so a weight repair
## can be scored before and after.
##
##   & $g --path <proj> -s probe_weight_audit.gd

const MODELS := {
	"mike": "res://assets/people/mike_fixed.glb",
	"hopper": "res://assets/people/eric.glb",
	"eleven": "res://assets/people/claudia.glb",
	"carla": "res://assets/people/carla.glb",
}
## A vertex further than this from every bone of its chain is not plausibly bound
## to any of them.
const BAD := 0.25


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	for id in MODELS:
		_dump(String(id), String(MODELS[id]))
	quit()


func _dump(id: String, path: String) -> void:
	var ps := load(path) as PackedScene
	if ps == null:
		return
	var inst: Node3D = ps.instantiate()
	get_root().add_child(inst)
	var sk := _skel(inst)
	var meshes: Array = []
	_collect(inst, meshes)
	if sk == null:
		inst.queue_free()
		return
	# Each bone as a segment: its rest origin to its first child's rest origin.
	var seg_a: Array = []
	var seg_b: Array = []
	for i in sk.get_bone_count():
		seg_a.append(sk.get_bone_global_rest(i).origin)
		seg_b.append(sk.get_bone_global_rest(i).origin)
	for i in sk.get_bone_count():
		for c in sk.get_bone_count():
			if sk.get_bone_parent(c) == i:
				seg_b[i] = sk.get_bone_global_rest(c).origin
				break
	print("=== %s" % id)
	var worst: Dictionary = {}
	var total_bad := 0
	var total_verts := 0
	for mi in meshes:
		var m: MeshInstance3D = mi
		if m.mesh == null or m.skin == null:
			continue
		var arr: Array = m.mesh.surface_get_arrays(0)
		var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
		var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
		var weights: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
		var nv := verts.size()
		var stride := bones.size() / nv if nv > 0 else 4
		total_verts += nv
		for v in nv:
			var p := verts[v]
			for k in stride:
				var o := v * stride + k
				if o >= bones.size():
					break
				var bi := int(bones[o])
				var w := float(weights[o])
				if w < 0.2 or bi < 0 or bi >= seg_a.size():
					continue
				var a: Vector3 = seg_a[bi]
				var b: Vector3 = seg_b[bi]
				var d := _seg_dist(p, a, b)
				if d <= BAD:
					continue
				total_bad += 1
				var rec: Dictionary = worst.get(bi, {"n": 0, "worst": 0.0, "at": Vector3.ZERO})
				rec["n"] = int(rec["n"]) + 1
				if d > float(rec["worst"]):
					rec["worst"] = d
					rec["at"] = p
				worst[bi] = rec
	var keys: Array = worst.keys()
	keys.sort_custom(func(a, b): return int(worst[a]["n"]) > int(worst[b]["n"]))
	print("  %d/%d weighed verts bound to a bone they are >%.2f m away from" % [
		total_bad, total_verts, BAD])
	for bi in keys.slice(0, 14):
		var r: Dictionary = worst[bi]
		var at: Vector3 = r["at"]
		print("    %-22s bad=%4d  worst=%.3f m  at=(%6.3f,%6.3f,%6.3f)  bone y=%.2f" % [
			sk.get_bone_name(int(bi)), int(r["n"]), float(r["worst"]),
			at.x, at.y, at.z, (seg_a[int(bi)] as Vector3).y])
	inst.queue_free()


func _seg_dist(p: Vector3, a: Vector3, b: Vector3) -> float:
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
		if r != null:
			return r
	return null


func _collect(n: Node, out: Array) -> void:
	if n is MeshInstance3D:
		out.append(n)
	for c in n.get_children():
		_collect(c, out)