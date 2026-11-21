extends SceneTree
## Debug: dump the raw instance transforms and the measured model AABBs the
## placer actually uses, to find why placed sizes ignore the fit scale.

const PlacerScript := preload("res://scripts/building_placer.gd")


func _initialize() -> void:
	var f := FileAccess.open("res://data/world3d.json", FileAccess.READ)
	var town: Dictionary = JSON.parse_string(f.get_as_text())
	f.close()
	var p := PlacerScript.new()
	get_root().add_child(p)
	var wb_w := float(town.get("worldW", 672))
	var wb_d := float(town.get("worldD", 384))
	var cbx := func(x: float) -> float: return x - wb_w * 0.5
	var cbz := func(z: float) -> float: return z - wb_d * 0.5
	p.place(town, cbx, cbz)

	print("=== min_scale=%f max_scale=%f ===" % [p.min_scale, p.max_scale])
	var models: Dictionary = p.get("_models")
	var keys: Array = models.keys()
	keys.sort()
	print("=== prepared model AABBs (as the placer sees them) ===")
	for k in keys:
		var prep: Dictionary = models[k]
		var ab: AABB = prep["aabb"]
		print("  %-26s aabb pos=%s size=%s" % [String(k).get_file(),
			str(ab.position), str(ab.size)])

	var sources: Dictionary = p.get("_sources")
	print("=== categories ===")
	for c in sources.keys():
		var lst: Array = sources[c]
		var names: Array = []
		for q in lst:
			names.append(String(q).get_file())
		print("  %-10s %s" % [String(c), str(names)])

	print("=== raw instance transforms, first 6 of each group ===")
	for c in p.get_children():
		if not (c is Node3D) or String(c.name) != "InstancedBuildings":
			continue
		for g in (c as Node3D).get_children():
			if not (g is MultiMeshInstance3D):
				continue
			var mmi := g as MultiMeshInstance3D
			var mm: MultiMesh = mmi.multimesh
			print("  group %s  n=%d  mesh aabb size=%s" % [String(mmi.name),
				mm.instance_count, str(mm.mesh.get_aabb().size)])
			for i in mini(3, mm.instance_count):
				var xf := mm.get_instance_transform(i)
				print("    xf[%d] basis.x=%s basis.y=%s origin=%s scale=%s" % [i,
					str(xf.basis.x), str(xf.basis.y), str(xf.origin),
					str(xf.basis.get_scale())])
	quit()