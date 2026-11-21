extends SceneTree
## Which bone OWNS which vertices? The renders show a sheet of denim stretched
## from mike's hip up into the air, and the hand-shaped blob it stretches toward
## is the right hand. Either the asset binds jeans geometry to an arm bone, or
## the rig moves that arm somewhere the mesh cannot follow. This probe prints the
## raw skin binding — bone list with parents, and how many vertices each bone
## owns — so the answer stops being a guess.
##
##   & $g --path <proj> -s probe_mesh_weights.gd

const MODELS := {
	"mike": "res://assets/people/mike_fixed.glb",
	"mike_og": "res://assets/people/mike.glb",
	"hopper": "res://assets/people/eric.glb",
	"eleven": "res://assets/people/claudia.glb",
	"carla": "res://assets/people/carla.glb",
}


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
		print("%s MISSING" % id)
		return
	var root: Node = ps.instantiate()
	get_root().add_child(root)
	var sk := _skel(root)
	if sk == null:
		print("%s: no skeleton" % id)
		root.queue_free()
		return
	print("=== %s  %s  bones=%d" % [id, path, sk.get_bone_count()])
	var name_of := {}
	for i in sk.get_bone_count():
		var p := sk.get_bone_parent(i)
		var r := sk.get_bone_rest(i)
		name_of[i] = sk.get_bone_name(i)
		print("  [%2d] %-24s parent=%-24s rest_o=(%6.3f,%6.3f,%6.3f)" % [
			i, sk.get_bone_name(i), ("" if p < 0 else sk.get_bone_name(p)),
			r.origin.x, r.origin.y, r.origin.z])
	var mis: Array = []
	_collect_meshes(root, mis)
	for mi in mis:
		var m: MeshInstance3D = mi
		var skin: Skin = mi.skin
		print("  mesh '%s' surfaces=%d skin=%s" % [
			mi.name, m.mesh.get_surface_count() if m.mesh else 0,
			("none" if skin == null else "bind=%d" % skin.get_bind_count())])
		if m.mesh == null:
			continue
		for s in m.mesh.get_surface_count():
			var arr: Array = m.mesh.surface_get_arrays(s)
			var bones = arr[Mesh.ARRAY_BONES]
			var weights = arr[Mesh.ARRAY_WEIGHTS]
			if bones == null or weights == null:
				print("    surf%d: no bone arrays (%d verts)" % [
					s, (arr[Mesh.ARRAY_VERTEX] as PackedVector3Array).size()])
				continue
			var nb: int = (bones as PackedInt32Array).size()
			var nw: int = (weights as PackedFloat32Array).size()
			# Godot exports 4 or 8 influences per vertex; derive which from the
			# ratio rather than assuming, or every index past the first four lands
			# on the wrong vertex.
			var nvt: int = (arr[Mesh.ARRAY_VERTEX] as PackedVector3Array).size()
			var stride := 4
			if nvt > 0 and nb / nvt == 8:
				stride = 8
			var counts := {}
			var box := {}
			var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
			var nv := verts.size()
			for v in nv:
				for k in stride:
					var o := v * stride + k
					if o >= nb or o >= nw:
						break
					var bi := int(bones[o])
					var w := float(weights[o])
					if w < 0.15:
						continue
					counts[bi] = int(counts.get(bi, 0)) + 1
					if not box.has(bi):
						box[bi] = AABB(verts[v], Vector3.ZERO)
					else:
						box[bi] = (box[bi] as AABB).expand(verts[v])
			var order: Array = counts.keys()
			order.sort_custom(func(a, b): return int(counts[a]) > int(counts[b]))
			print("    surf%d verts=%d stride=%d  %d bones own >15%% weight" % [
				s, nv, stride, order.size()])
			for bi in order.slice(0, 40):
				var b: AABB = box[bi]
				print("      bone %-24s verts=%4d  box y=%5.2f..%5.2f x=%5.2f..%5.2f" % [
					String(name_of.get(bi, "?%d" % int(bi))), int(counts[bi]),
					b.position.y, b.end.y, b.position.x, b.end.x])
	root.queue_free()


func _skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _skel(c)
		if r != null:
			return r
	return null


func _collect_meshes(n: Node, out: Array) -> void:
	if n is MeshInstance3D:
		out.append(n)
	for c in n.get_children():
		_collect_meshes(c, out)