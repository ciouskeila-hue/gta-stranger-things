extends SceneTree
## Audit probe: detect placed buildings whose footprints overlap each other, and
## report how far each instance spills outside its own parcel.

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
	var cbx := func(x: float) -> float: return x - wb_w * 0.5
	var cbz := func(z: float) -> float: return z - wb_d * 0.5
	p.place(town, cbx, cbz)

	# Collect world-space AABBs of every instance.
	var boxes: Array = []
	var root: Node3D = null
	for c in p.get_children():
		if c is Node3D and String(c.name) == "InstancedBuildings":
			root = c as Node3D
	for c in root.get_children():
		if not (c is MultiMeshInstance3D):
			continue
		var mmi := c as MultiMeshInstance3D
		var mm: MultiMesh = mmi.multimesh
		var box: AABB = mm.mesh.get_aabb()
		for i in mm.instance_count:
			var xf: Transform3D = mm.get_instance_transform(i)
			var mn := Vector3(1e9, 1e9, 1e9)
			var mx := Vector3(-1e9, -1e9, -1e9)
			for k in 8:
				var w: Vector3 = xf * box.get_endpoint(k)
				mn = Vector3(minf(mn.x, w.x), minf(mn.y, w.y), minf(mn.z, w.z))
				mx = Vector3(maxf(mx.x, w.x), maxf(mx.y, w.y), maxf(mx.z, w.z))
			boxes.append({"min": mn, "max": mx, "name": String(mmi.name)})

	print("instances measured: %d" % boxes.size())
	var overlaps := 0
	var worst := 0.0
	var worst_pair := ""
	for i in boxes.size():
		for j in range(i + 1, boxes.size()):
			var a: Dictionary = boxes[i]
			var b: Dictionary = boxes[j]
			var amn: Vector3 = a["min"]
			var amx: Vector3 = a["max"]
			var bmn: Vector3 = b["min"]
			var bmx: Vector3 = b["max"]
			var ox: float = minf(amx.x, bmx.x) - maxf(amn.x, bmn.x)
			var oz: float = minf(amx.z, bmx.z) - maxf(amn.z, bmn.z)
			if ox > 0.05 and oz > 0.05:
				overlaps += 1
				var area: float = ox * oz
				if area > worst:
					worst = area
					worst_pair = "%s <-> %s  %.1f x %.1f m" % [
						String(a["name"]), String(b["name"]), ox, oz]
	print("overlapping instance pairs: %d" % overlaps)
	print("worst overlap: %.1f m2  %s" % [worst, worst_pair])

	# Spill outside the parcel: compare each instance to the entry it came from.
	var spill := 0
	var spill_worst := 0.0
	for k in mini(boxes.size(), entries.size()):
		var e: Dictionary = entries[k]
		var pw: float = float(e.get("w", 1.0))
		var pd: float = float(e.get("d", 1.0))
		var a: Dictionary = boxes[k]
		var amn: Vector3 = a["min"]
		var amx: Vector3 = a["max"]
		var bw: float = amx.x - amn.x
		var bd: float = amx.z - amn.z
		var ratio: float = maxf(bw / maxf(0.1, pw), bd / maxf(0.1, pd))
		if ratio > 1.05:
			spill += 1
			if ratio > spill_worst:
				spill_worst = ratio
	print("instances spilling past their parcel by >5%%: %d" % spill)
	print("worst parcel spill factor: %.2fx" % spill_worst)
	quit()
