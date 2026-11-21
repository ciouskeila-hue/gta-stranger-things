extends SceneTree
## Smoke test for the extracted interior GLBs: import and load each one.
##   godot --headless --path <project> --script res://scripts/check_interior_glb.gd

const DIR := "res://assets/interiors/"

var failures: int = 0


func check(cond: bool, msg: String) -> void:
	if cond:
		print("  ok   ", msg)
	else:
		failures += 1
		print("  FAIL ", msg)


func _init() -> void:
	print("interior GLB smoke test")
	var names: PackedStringArray = DirAccess.get_files_at(DIR)
	var glbs: Array[String] = []
	for n: String in names:
		if n.ends_with(".glb"):
			glbs.append(n)
	glbs.sort()
	check(glbs.size() == 9, "found 9 GLBs (got %d)" % glbs.size())

	for n: String in glbs:
		var path: String = DIR + n
		var res: Resource = ResourceLoader.load(path, "PackedScene")
		if res == null:
			failures += 1
			print("  FAIL cannot load ", path)
			continue
		var scene: PackedScene = res
		var inst: Node = scene.instantiate()
		var mesh_insts: Array[MeshInstance3D] = []
		_collect(inst, mesh_insts)
		check(mesh_insts.size() > 0, "%s has mesh instances (%d)" % [n, mesh_insts.size()])

		var verts: int = 0
		var surfaces: int = 0
		var aabb := AABB()
		var first := true
		for mi: MeshInstance3D in mesh_insts:
			if mi.mesh == null:
				continue
			surfaces += mi.mesh.get_surface_count()
			verts += mi.mesh.get_faces().size() / 3
			var box: AABB = mi.get_aabb()
			if first:
				aabb = box
				first = false
			else:
				aabb = aabb.merge(box)
		check(verts > 100, "%s has geometry (%d tris)" % [n, verts])
		check(surfaces > 0, "%s has surfaces (%d)" % [n, surfaces])
		# Y-up check: interiors are ~3 m tall, not 20 m tall
		check(aabb.size.y > 1.0 and aabb.size.y < 6.0,
			"%s height %.2f m is room-like" % [n, aabb.size.y])
		check(aabb.size.x > 3.0 and aabb.size.z > 3.0,
			"%s footprint %.2f x %.2f m" % [n, aabb.size.x, aabb.size.z])
		inst.free()

	print("\n%s (%d failures)" % ["PASS" if failures == 0 else "FAIL", failures])
	quit(0 if failures == 0 else 1)


func _collect(node: Node, out: Array[MeshInstance3D]) -> void:
	if node is MeshInstance3D:
		out.append(node)
	for child: Node in node.get_children():
		_collect(child, out)
