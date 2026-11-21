extends SceneTree
## Is the glTF file's ROOT node transform being applied — to the mesh, to the
## skeleton, or to neither?
##
## probe_tear reconstructed skinning by hand and got vertices travelling tens of
## centimetres that the render does not show. That can only mean the renderer
## applies something my reconstruction does not. A glTF exporter may bake a scale
## or a Y-up/Z-up correction onto a wrapper node; if the mesh and the skeleton sit
## under DIFFERENT wrappers, or if one of them carries the transform and the other
## does not, the bind matrices are in a different space than the bones, and the
## error is not visible until a bone rotates.
##
##   & $g --path <proj> -s probe_export_scale.gd

const MODELS := {
	"mike_fixed": "res://assets/people/mike_fixed.glb",
	"hopper": "res://assets/people/eric.glb",
	"eleven": "res://assets/people/claudia.glb",
	"carla": "res://assets/people/carla.glb",
}


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	for id in MODELS:
		var path := String(MODELS[id])
		var ps := load(path) as PackedScene
		if ps == null:
			continue
		var inst: Node3D = ps.instantiate()
		get_root().add_child(inst)
		print("=== %s" % id)
		_tree(inst, 0)
		var sk := _skel(inst)
		var meshes: Array = []
		_collect(inst, meshes)
		if sk != null:
			print("  skeleton global basis=%s origin=%s" % [
				str(sk.global_transform.basis.get_scale()),
				str(sk.global_transform.origin)])
			var sk_path := str(inst.get_path_to(sk))
			for mi in meshes:
				var m: MeshInstance3D = mi
				if m.skin == null:
					continue
				print("  mesh '%s' (%s) global scale=%s  skel is ancestor=%s  path=%s" % [
					m.name, str(inst.get_path_to(m)),
					str(m.global_transform.basis.get_scale()),
					str(sk.is_ancestor_of(m)), sk_path])
				var bad := 0
				var worst := 0.0
				var ws := Vector3.INF
				for b in m.skin.get_bind_count():
					var bp: Transform3D = m.skin.get_bind_pose(b)
					var inv: Transform3D = sk.get_bone_global_rest(b).affine_inverse()
					var prod := bp * inv
					var s := prod.basis.get_scale()
					var err := maxf(maxf(absf(s.x - 1.0), absf(s.y - 1.0)), absf(s.z - 1.0))
					var err2 := prod.origin.length()
					var e := maxf(err, err2)
					if e > 0.02:
						bad += 1
						if e > worst:
							worst = e
							ws = s
				print("    bind_pose*bone_rest^-1: %d/%d binds disagree by >2%% (worst %.3f scale=%s)" % [
					bad, m.skin.get_bind_count(), worst, str(ws)])
		inst.queue_free()
	quit()


func _tree(n: Node, depth: int) -> void:
	var extra := ""
	if n is Node3D:
		var t: Transform3D = (n as Node3D).transform
		var s := t.basis.get_scale()
		if absf(s.x - 1.0) > 1e-4 or absf(s.y - 1.0) > 1e-4 or absf(s.z - 1.0) > 1e-4 \
				or t.origin.length() > 1e-4 or absf(t.basis.determinant() - 1.0) > 1e-4:
			extra = "  T scale=%s origin=%s det=%.4f" % [
				str(s), str(t.origin), t.basis.determinant()]
	if depth <= 3:
		print("%s%s%s" % ["    ".repeat(depth), n.name, extra])
	for c in n.get_children():
		_tree(c, depth + 1)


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