extends SceneTree
## Probe: measure the five new commercial GLBs. Prints AABB size/centre/min and
## the position of the mesh's own "front" evidence (min/max Z vertex mass) so the
## storefront side can be identified without guessing.

func _initialize() -> void:
	var paths := [
		"res://assets/buildings/shop_main_street.glb",
		"res://assets/buildings/shop_corner_diner.glb",
		"res://assets/buildings/shop_grocery.glb",
		"res://assets/buildings/shop_arcade.glb",
		"res://assets/buildings/public_police_station.glb",
	]
	for p in paths:
		if not ResourceLoader.exists(p):
			print("MISSING ", p)
			continue
		var scene: PackedScene = load(p) as PackedScene
		if scene == null:
			print("NULL SCENE ", p)
			continue
		var inst: Node = scene.instantiate()
		var parts: Array = []
		if inst is MeshInstance3D:
			parts.append(inst)
		for n in inst.find_children("*", "MeshInstance3D", true, false):
			parts.append(n)
		var box := AABB()
		var first := true
		var tris := 0
		var nsurf := 0
		for mi in parts:
			var m: Mesh = (mi as MeshInstance3D).mesh
			if m == null:
				continue
			var xf := _acc(inst, mi)
			var b: AABB = _xform(xf, m.get_aabb())
			if first:
				box = b
				first = false
			else:
				box = box.merge(b)
			nsurf += m.get_surface_count()
			for s in m.get_surface_count():
				var arr: Array = m.surface_get_arrays(s)
				var v: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
				tris += int(float(v.size()) / 3.0)
		print("%s parts=%d surf=%d tris=%d size=(%.3f, %.3f, %.3f) centre=(%.3f, %.3f, %.3f) min=(%.3f, %.3f, %.3f)" % [
			p.get_file(), parts.size(), nsurf, tris,
			box.size.x, box.size.y, box.size.z,
			box.get_center().x, box.get_center().y, box.get_center().z,
			box.position.x, box.position.y, box.position.z])
		# Material list (name + albedo texture) for the ones that ship textures.
		for mi in parts:
			var m2: Mesh = (mi as MeshInstance3D).mesh
			if m2 == null:
				continue
			for s in m2.get_surface_count():
				var mat: Material = m2.surface_get_material(s)
				var label := "none"
				if mat is BaseMaterial3D:
					var bm: BaseMaterial3D = mat
					label = "albedo=%s" % (bm.albedo_texture.resource_path if bm.albedo_texture else "flat")
				print("    surface %d: %s" % [s, label])
		inst.free()
	quit()


func _acc(root: Node, node: Node) -> Transform3D:
	var xf := Transform3D.IDENTITY
	var n: Node = node
	while n != null and n != root:
		if n is Node3D:
			xf = (n as Node3D).transform * xf
		n = n.get_parent()
	return xf


func _xform(xf: Transform3D, box: AABB) -> AABB:
	var mn := Vector3(INF, INF, INF)
	var mx := Vector3(-INF, -INF, -INF)
	for i in 8:
		var c: Vector3 = xf * box.get_endpoint(i)
		mn = Vector3(minf(mn.x, c.x), minf(mn.y, c.y), minf(mn.z, c.z))
		mx = Vector3(maxf(mx.x, c.x), maxf(mx.y, c.y), maxf(mx.z, c.z))
	return AABB(mn, mx - mn)