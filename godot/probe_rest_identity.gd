extends SceneTree
## At REST, does the skinning reproduce the bind pose — on every model, and
## especially on the face?
##
## `probe_face_chain.gd` reported hopper's jaw 106 degrees away from its rest while
## its own local pose rotation was exactly zero, and `probe_jaw_raw.gd` showed the
## jaw's rest offset from the head is 110 degrees IN THE ASSET. Neither of those is
## necessarily a defect: what matters is whether the MESH comes out of the skin
## transform looking like the mesh that was authored.
##
## The identity to test is `G_rest(bone) * bind_pose(bone) == I` for every bone. It
## held on mike (0/20 bones bad). If it fails on the facial bones of the scans, the
## mouth is deformed at rest — a visible defect, and one the tear metric was
## reporting correctly all along.
##
##   & $g --path <proj> -s probe_rest_identity.gd

const MODELS := {
	"hopper": "res://assets/people/eric.glb",
	"carla": "res://assets/people/carla.glb",
	"eleven": "res://assets/people/claudia.glb",
	"mike": "res://assets/people/mike_fixed.glb",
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
			print("%s: missing skeleton/skin" % id)
			inst.queue_free()
			continue
		sk.reset_bone_poses()
		print("=== %s  bones=%d binds=%d" % [
			id, sk.get_bone_count(), mi.skin.get_bind_count()])
		var bad := 0
		var rows: Array = []
		for b in mi.skin.get_bind_count():
			var bone_idx := mi.skin.get_bind_bone(b)
			if bone_idx < 0:
				# bound by name, not index
				var nm := String(mi.skin.get_bind_name(b))
				bone_idx = sk.find_bone(nm)
			if bone_idx < 0 or bone_idx >= sk.get_bone_count():
				continue
			var g := sk.get_bone_global_rest(bone_idx)
			var bind := mi.skin.get_bind_pose(b)
			var m := g * bind
			var q := m.basis.get_rotation_quaternion()
			var ang := rad_to_deg(q.get_angle())
			var off := m.origin.length()
			if ang > 0.5 or off > 0.005:
				bad += 1
				rows.append([ang, off, sk.get_bone_name(bone_idx)])
		rows.sort_custom(func(x, y): return float(x[0]) > float(y[0]))
		print("  bones where G_rest * bind != I: %d" % bad)
		for r in rows.slice(0, 8):
			print("    %-14s rotation %.2f deg, translation %.4f m" % [
				String(r[2]), float(r[0]), float(r[1])])
		# The lip gap at rest: the horizontal span between the upper and lower lip
		# vertices, measured off the skinned cloud the way the renderer would.
		var arr: Array = mi.mesh.surface_get_arrays(0)
		var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
		var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
		var weights: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
		var jaw_bone := sk.find_bone("jaw")
		var worst := 0.0
		var worst_at := Vector3.ZERO
		var nv := verts.size()
		for v in nv:
			var p := Vector3.ZERO
			var wsum := 0.0
			for k in 4:
				var o := v * 4 + k
				if o >= bones.size():
					break
				var bi := int(bones[o])
				var w := float(weights[o])
				if w <= 0.0 or bi < 0 or bi >= mi.skin.get_bind_count():
					continue
				wsum += w
				p += (sk.get_bone_global_rest(bi) * mi.skin.get_bind_pose(bi)) \
					* verts[v] * w
			if wsum > 1e-4:
				p /= wsum
			var d := p.distance_to(verts[v])
			if d > worst:
				worst = d
				worst_at = verts[v]
		print("  max skinned-vs-raw displacement at rest: %.5f m at %s (jaw bone %d)" % [
			worst, _str(worst_at), jaw_bone])
		inst.queue_free()
		await process_frame
	quit()


func _skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _skel(c)
		if r != null:
			return r
	return null


func _mesh(n: Node) -> MeshInstance3D:
	if n is MeshInstance3D and n.skin != null:
		return n
	for c in n.get_children():
		var r := _mesh(c)
		if r != null:
			return r
	return null


func _str(v: Vector3) -> String:
	return "(%.3f %.3f %.3f)" % [v.x, v.y, v.z]