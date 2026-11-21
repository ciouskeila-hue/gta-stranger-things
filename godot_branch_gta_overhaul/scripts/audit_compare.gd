extends SceneTree
## Compare each placed instance against the town.json entry it came from:
## declared height h vs actual placed height, and placed footprint vs parcel.

const PlacerScript := preload("res://scripts/building_placer.gd")


func _initialize() -> void:
	var f := FileAccess.open("res://data/town.json", FileAccess.READ)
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

	var inst: Array = []
	for c in root.get_children():
		if not (c is MultiMeshInstance3D):
			continue
		var mmi := c as MultiMeshInstance3D
		var mm: MultiMesh = mmi.multimesh
		var box: AABB = mm.mesh.get_aabb()
		for i in mm.instance_count:
			var xf: Transform3D = mm.get_instance_transform(i)
			var s: Vector3 = xf.basis.get_scale()
			inst.append({"o": xf.origin, "w": box.size.x * s.x,
				"d": box.size.z * s.z, "h": box.size.y * s.y,
				"sc": s.x, "name": String(mmi.name)})

	# Pair each instance with the nearest parcel centre.
	var too_tall := 0
	var too_wide := 0
	var over_h := []
	var over_p := []
	for it in inst:
		var best := 1e18
		var be: Dictionary = {}
		for e in entries:
			var ex: float = float(e["x"]) + float(e["w"]) * 0.5 - wb_w * 0.5
			var ez: float = float(e["y"]) + float(e["d"]) * 0.5 - wb_d * 0.5
			var dd: float = (ex - it["o"].x) * (ex - it["o"].x) + (ez - it["o"].z) * (ez - it["o"].z)
			if dd < best:
				best = dd
				be = e
		var eh: float = float(be.get("h", 1.0))
		var pw: float = float(be.get("w", 1.0))
		var pd: float = float(be.get("d", 1.0))
		var hr: float = it["h"] / maxf(0.1, eh)
		var pr: float = maxf(it["w"] / pw, it["d"] / pd)
		if hr > 1.25:
			too_tall += 1
			over_h.append([hr, it, be])
		if pr > 1.05:
			too_wide += 1
			over_p.append([pr, it, be])
	print("instances: %d" % inst.size())
	print("placed height exceeds declared h by >25%%: %d" % too_tall)
	print("placed footprint exceeds parcel by >5%% : %d" % too_wide)
	over_h.sort_custom(func(a, b): return float(a[0]) > float(b[0]))
	print("--- worst 8 height overshoots ---")
	for r in over_h.slice(0, 8):
		var it: Dictionary = r[1]
		var be: Dictionary = r[2]
		print("  %-30s placed %5.1f m vs declared %4.1f m  (%.1fx)   parcel %2.0fx%2.0f"
			% [String(it["name"]), float(it["h"]), float(be.get("h", 0)),
				float(r[0]), float(be.get("w", 0)), float(be.get("d", 0))])
	over_p.sort_custom(func(a, b): return float(a[0]) > float(b[0]))
	print("--- worst 8 footprint overshoots ---")
	for r in over_p.slice(0, 8):
		var it2: Dictionary = r[1]
		var be2: Dictionary = r[2]
		print("  %-30s placed %5.1f x %5.1f m on parcel %2.0f x %2.0f  (%.2fx)"
			% [String(it2["name"]), float(it2["w"]), float(it2["d"]),
				float(be2.get("w", 0)), float(be2.get("d", 0)), float(r[0])])
	quit()