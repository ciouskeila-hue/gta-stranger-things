extends SceneTree
## Do any building GLBs carry vertex colours?
##
## Turning on vertex_color_use_as_albedo to get per-instance MultiMesh tints is
## only safe if the meshes do not already use their vertex colours for something
## real. A mesh with baked vertex colour would then be multiplied by the tint a
## second time and come out dark or wrongly coloured. Prints the per-model answer
## with the actual min/max so this is not an assumption.

const MODEL_DIR := "res://assets/buildings/"


func _initialize() -> void:
	var dir := DirAccess.open(MODEL_DIR)
	var names: Array[String] = []
	dir.list_dir_begin()
	var d := dir.get_next()
	while d != "":
		if not dir.current_is_dir() and d.to_lower().ends_with(".glb"):
			names.append(d)
		d = dir.get_next()
	dir.list_dir_end()
	names.sort()

	for n in names:
		var ps: PackedScene = load(MODEL_DIR + n) as PackedScene
		if ps == null:
			continue
		var inst: Node = ps.instantiate()
		var parts: Array[MeshInstance3D] = []
		if inst is MeshInstance3D:
			parts.append(inst as MeshInstance3D)
		for c in inst.find_children("*", "MeshInstance3D", true, false):
			parts.append(c as MeshInstance3D)

		var with_colour := 0
		var surfaces := 0
		var lo := 1.0
		var hi := 0.0
		var blobs := 0
		for p in parts:
			var m: Mesh = p.mesh
			if m == null:
				continue
			for s in m.get_surface_count():
				surfaces += 1
				var arr: Array = m.surface_get_arrays(s)
				var cv: Variant = arr[Mesh.ARRAY_COLOR]
				if cv == null:
					continue
				var pc: PackedColorArray = cv
				if pc.is_empty():
					continue
				with_colour += 1
				for c in pc:
					if not c.is_equal_approx(Color.WHITE):
						blobs += 1
					lo = minf(lo, minf(c.r, minf(c.g, c.b)))
					hi = maxf(hi, maxf(c.r, maxf(c.g, c.b)))
		print("%-32s surfaces=%2d  with_colour=%2d  non_white=%6d  range %.2f..%.2f" % [
			n, surfaces, with_colour, blobs, lo, hi])
		inst.free()
	print("DONE")
	quit(0)