extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	if ps == null:
		print("LOAD FAILED")
		quit(); return
	var inst = ps.instantiate()
	print("ROOT: ", inst.name, " type=", inst.get_class())
	_dump(inst, 0)
	quit()

func _dump(n: Node, depth: int) -> void:
	var pad = ""
	for i in depth: pad += "  "
	print(pad, n.name, " [", n.get_class(), "]")
	if n is MeshInstance3D:
		var mi = n as MeshInstance3D
		print(pad, "   surfaces=", mi.mesh.get_surface_count() if mi.mesh else -1)
		for s in range(mi.mesh.get_surface_count() if mi.mesh else 0):
			var m = mi.get_active_material(s)
			print(pad, "   surf", s, " mat=", m.resource_name if m else "null", " type=", m.get_class() if m else "-")
	if n is Skeleton3D:
		var sk = n as Skeleton3D
		print(pad, "   bones=", sk.get_bone_count())
		var nm = []
		for i in sk.get_bone_count(): nm.append(sk.get_bone_name(i))
		print(pad, "   names=", nm)
	for c in n.get_children():
		_dump(c, depth + 1)