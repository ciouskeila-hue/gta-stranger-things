extends SceneTree
const P := "res://assets/people/mike.glb"
func _initialize() -> void:
	await _run()
	quit()
func _run() -> void:
	var inst: Node3D = (load(P) as PackedScene).instantiate()
	get_root().add_child(inst)
	for i in 4:
		await process_frame
	var sk := _skel(inst)
	var mis: Array = []
	_mesh(inst, mis)
	print("skel bones=%d mesh=%d" % [sk.get_bone_count(), mis.size()])
	for mi in mis:
		var m: MeshInstance3D = mi
		var arr: Array = m.mesh.surface_get_arrays(0)
		print("  mesh verts=%d surfaces=%d skin=%s" % [(arr[Mesh.ARRAY_VERTEX] as PackedVector3Array).size(), m.mesh.get_surface_count(), "yes" if m.skin else "NO"])
		if m.skin:
			print("    binds=%d" % m.skin.get_bind_count())
			for b in m.skin.get_bind_count():
				print("      %d %s" % [b, String(m.skin.get_bind_name(b))])
	for b in sk.get_bone_count():
		print("  bone %d %s parent=%d" % [b, String(sk.get_bone_name(b)), sk.get_bone_parent(b)])
	quit()
func _skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D: return n
	for c in n.get_children():
		var r := _skel(c)
		if r: return r
	return null
func _mesh(n: Node, out: Array) -> void:
	if n is MeshInstance3D: out.append(n)
	for c in n.get_children(): _mesh(c, out)
