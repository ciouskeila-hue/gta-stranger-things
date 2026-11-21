extends SceneTree
## Is every bone sitting where the flesh it owns actually is?
##
## A bone's rest origin must lie near the centroid of the vertices it owns. It can
## be authored anywhere and still render correctly at rest — because each bind is
## the exact inverse of its own rest, `G_rest * bind == I` holds no matter where
## the bone is — so the rest pose cannot detect a misplaced skeleton. Rotations
## can: every vertex swings around the bone's origin, and a bone 20 cm from its
## own flesh swings the flesh 20 cm.
##
## mike's `shoulder_l` origin measures x=0.467 on a mesh whose half-width is 0.242,
## which is outside the body. This prints that gap for every bone on every model.
##
##   & $g --path <proj> -s probe_bone_placement.gd

const MODELS := {
	"mike": "res://assets/people/mike_fixed.glb",
	"mike_old": "res://assets/people/mike.glb",
	"hopper": "res://assets/people/eric.glb",
	"carla": "res://assets/people/carla.glb",
	"eleven": "res://assets/people/claudia.glb",
}


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	for id in MODELS:
		var ps := load(String(MODELS[id])) as PackedScene
		if ps == null:
			continue
		var inst: Node3D = ps.instantiate()
		get_root().add_child(inst)
		for i in 4:
			await process_frame
		var sk := _skel(inst)
		var mi := _mesh(inst)
		if sk == null or mi == null or mi.skin == null:
			inst.queue_free()
			continue
		sk.reset_bone_poses()
		var arr: Array = mi.mesh.surface_get_arrays(0)
		var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
		var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
		var weights: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
		var nb := mi.skin.get_bind_count()
		# weight-weighted centroid per bind
		var acc := {}
		var wsum := {}
		var dom_centroid := {}
		for v in verts.size():
			for k in 4:
				var o := v * 4 + k
				if o >= bones.size():
					break
				var bi := int(bones[o])
				var w := float(weights[o])
				if w <= 0.0 or bi < 0 or bi >= nb:
					continue
				acc[bi] = (acc.get(bi, Vector3.ZERO) as Vector3) + verts[v] * w
				wsum[bi] = float(wsum.get(bi, 0.0)) + w
		var lo := Vector3(1e9, 1e9, 1e9)
		var hi := Vector3(-1e9, -1e9, -1e9)
		for v in verts:
			lo = lo.min(v)
			hi = hi.max(v)
		print("=== %s  bones=%d binds=%d  mesh bounds x[%.3f,%.3f] y[%.3f,%.3f] z[%.3f,%.3f]" % [
			id, sk.get_bone_count(), nb, lo.x, hi.x, lo.y, hi.y, lo.z, hi.z])
		var rows: Array = []
		for b in nb:
			var nm := String(mi.skin.get_bind_name(b))
			var skel_i := sk.find_bone(nm)
			var rest_pos := Vector3.ZERO
			if skel_i >= 0:
				rest_pos = sk.get_bone_global_rest(skel_i).origin
			else:
				# bind-only: derive mesh-space origin from the bind's inverse
				rest_pos = mi.skin.get_bind_pose(b).affine_inverse().origin
			var ws := float(wsum.get(b, 0.0))
			if ws < 1e-5:
				rows.append([999.0, nm, rest_pos, Vector3.ZERO, ws])
				continue
			var c: Vector3 = (acc[b] as Vector3) / ws
			rows.append([rest_pos.distance_to(c), nm, rest_pos, c, ws])
		rows.sort_custom(func(x, y): return float(x[0]) > float(y[0]))
		var bad := 0
		for r in rows:
			if float(r[0]) > 0.10:
				bad += 1
		print("  binds whose bone origin is >0.10 m from owned-vertex centroid: %d / %d" % [
			bad, nb])
		for r in rows.slice(0, 10):
			print("    %-14s off %.3f m  bone %s  centroid %s  owned weight %.1f" % [
				String(r[1]), float(r[0]), _s(r[2] as Vector3), _s(r[3] as Vector3),
				float(r[4])])
		inst.queue_free()
		await process_frame
	quit()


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