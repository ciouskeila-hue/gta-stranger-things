extends SceneTree
## Normal distribution of each species' leaf surface, in world space after the
## same flatten the world builder does. A horizontal leaf card should have a
## vertical normal (+Y or -Y). A card whose normal points DOWN receives no sun
## from above and renders as a dark plate from every street-level angle - the
## "green/dark box" in the town frames.

const NAMES := ["fir_sapling", "pine_sapling", "oak_medium", "elm_medium",
		"pine_tall", "fir_medium", "oak_large", "oak_young", "shrub_bush",
		"shrub_small", "shrub_groundcover", "stump", "tree_broad", "fir_tree"]


func _initialize() -> void:
	var wb: Node3D = (load("res://scripts/world_builder.gd") as GDScript).new()
	for nm in NAMES:
		var ps: PackedScene = load("res://assets/trees/%s.glb" % nm)
		if ps == null:
			print("%-18s LOAD FAILED" % nm)
			continue
		var mesh: Mesh = wb.call("_flatten_scene", ps)
		if mesh == null:
			continue
		for si in mesh.get_surface_count():
			var sm := mesh.surface_get_material(si) as StandardMaterial3D
			var is_leaf := sm and sm.albedo_texture \
					and (sm.albedo_texture.resource_path.contains("foliage")
					or sm.albedo_texture.resource_path.contains("leaves")
					or sm.albedo_texture.resource_path.contains("twig"))
			if not is_leaf:
				continue
			var arr := mesh.surface_get_arrays(si)
			var nrm: PackedVector3Array = arr[Mesh.ARRAY_NORMAL]
			var pos: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
			# Area-weight: count triangles and their face normal direction, which
			# is what decides whether a card is lit.
			var idx := PackedInt32Array()
			var iv: Variant = arr[Mesh.ARRAY_INDEX]
			if iv is PackedInt32Array:
				idx = iv
			var up := 0
			var down := 0
			var side := 0
			var tris := 0
			if idx.size() >= 3:
				for t in range(0, idx.size() - 2, 3):
					var a := pos[idx[t]]
					var b := pos[idx[t + 1]]
					var c := pos[idx[t + 2]]
					var fn := (b - a).cross(c - a)
					if fn.length() < 1e-9:
						continue
					fn = fn.normalized()
					tris += 1
					if fn.y > 0.5:
						up += 1
					elif fn.y < -0.5:
						down += 1
					else:
						side += 1
			var nsum := Vector3.ZERO
			for n in nrm:
				nsum += n
			print("%-16s surf%d %-26s verts=%-6d tris=%-5d  faces up/down/side = %d/%d/%d   meanNormal=%s"
					% [nm, si, sm.albedo_texture.resource_path.get_file(), pos.size(), tris,
					up, down, side, nsum.normalized()])
	print("DONE")
	quit(0)