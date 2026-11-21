extends SceneTree
## For a named model, print every instance's parcel, placed size, height and the
## ratio of placed footprint to parcel. Ground truth, not a reimplementation.

const PlacerScript := preload("res://scripts/building_placer.gd")


func _initialize() -> void:
	var f := FileAccess.open("res://data/world3d.json", FileAccess.READ)
	var town: Dictionary = JSON.parse_string(f.get_as_text())
	f.close()
	var entries: Array = town.get("buildings", [])
	var p := PlacerScript.new()
	get_root().add_child(p)
	var wb_w := float(town.get("worldW", 672))
	var wb_d := float(town.get("worldD", 384))
	p.place(town, func(x): return x - wb_w * 0.5, func(z): return z - wb_d * 0.5)

	var root: Node3D = null
	for c in p.get_children():
		if c is Node3D and String(c.name) == "InstancedBuildings":
			root = c as Node3D

	var groups: Dictionary = {}
	for c in root.get_children():
		if not (c is MultiMeshInstance3D):
			continue
		var mmi := c as MultiMeshInstance3D
		var mm: MultiMesh = mmi.multimesh
		var box: AABB = mm.mesh.get_aabb()
		var lst: Array = []
		for i in mm.instance_count:
			var xf: Transform3D = mm.get_instance_transform(i)
			lst.append({"o": xf.origin, "s": xf.basis.get_scale(), "box": box})
		groups[String(mmi.name)] = lst

	# Match instances back to parcels by centre distance.
	for gname in ["Buildings_shop_grocery_0", "Buildings_shop_main_street_0",
			"Buildings_shop_hardware_0", "Buildings_house_small_gable_0"]:
		var lst: Array = groups.get(gname, [])
		print("=== %s : %d instances ===" % [gname, lst.size()])
		var ratios: Array = []
		for it in lst:
			var o: Vector3 = it["o"]
			var s: Vector3 = it["s"]
			var box: AABB = it["box"]
			var w: float = box.size.x * s.x
			var d: float = box.size.z * s.z
			var h: float = box.size.y * s.y
			# nearest parcel centre
			var best := 1e18
			var be: Dictionary = {}
			for e in entries:
				var ex: float = float(e["x"]) + float(e["w"]) * 0.5 - wb_w * 0.5
				var ez: float = float(e["y"]) + float(e["d"]) * 0.5 - wb_d * 0.5
				var dd: float = (ex - o.x) * (ex - o.x) + (ez - o.z) * (ez - o.z)
				if dd < best:
					best = dd
					be = e
			var pw: float = float(be.get("w", 1))
			var pd: float = float(be.get("d", 1))
			ratios.append([w / maxf(0.1, pw), d / maxf(0.1, pd), w, d, h, pw, pd])
		ratios.sort_custom(func(a, b): return float(a[0]) > float(b[0]))
		for r in ratios.slice(0, 6):
			print("  placed %5.1f x %5.1f m, %5.2f m tall on parcel %3.0f x %3.0f m  (%.2fx / %.2fx)"
				% [r[2], r[3], r[4], r[5], r[6], r[0], r[1]])
		print("")
	quit()