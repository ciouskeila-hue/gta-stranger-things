extends SceneTree
## Counts forest instances, their triangles and the ground plane budget, to size
## the chunking plan.


func _initialize() -> void:
	var w: Dictionary = JSON.parse_string(
		FileAccess.get_file_as_string("res://data/world3d.json"))
	var cells: Array = w.get("forest", [])
	print("forest cells: %d" % cells.size())
	var kept := 0
	for c in cells:
		var tx := float(c.get("x", 0))
		var ty := float(c.get("y", 0))
		if int(tx * 7.0 + ty * 13.0) % 4 == 0:
			kept += 1
	print("trees placed: %d" % kept)

	for path in ["res://assets/trees/fir_tree.glb", "res://assets/trees/tree_broad.glb"]:
		var ps: PackedScene = load(path)
		var inst := ps.instantiate()
		var verts := 0
		var surfs := 0
		for n in inst.find_children("*", "MeshInstance3D", true, false):
			var m: Mesh = (n as MeshInstance3D).mesh
			if m:
				for s in m.get_surface_count():
					var arr := m.surface_get_arrays(s)
					var v: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
					verts += v.size()
					surfs += 1
		print("%s : %d surfaces, %d verts, AABB=%s" % [
			path.get_file(), surfs, verts, str(inst.get_aabb())])
		inst.free()
	quit()