extends SceneTree
## Locate each instance of a named model by world AABB, so an audit shot can be
## aimed at it. Prints the biggest ones.

const PlacerScript := preload("res://scripts/building_placer.gd")


func _initialize() -> void:
	var f := FileAccess.open("res://data/world3d.json", FileAccess.READ)
	var town: Dictionary = JSON.parse_string(f.get_as_text())
	f.close()
	var p := PlacerScript.new()
	get_root().add_child(p)
	var wb_w := float(town.get("worldW", 672))
	var wb_d := float(town.get("worldD", 384))
	p.place(town, func(x): return x - wb_w * 0.5, func(z): return z - wb_d * 0.5)
	var root: Node3D = null
	for c in p.get_children():
		if c is Node3D and String(c.name) == "InstancedBuildings":
			root = c as Node3D

	var want := "shop_grocery"
	for c in root.get_children():
		if not (c is MultiMeshInstance3D) or not String(c.name).contains(want):
			continue
		var mmi := c as MultiMeshInstance3D
		var mm: MultiMesh = mmi.multimesh
		var box: AABB = mm.mesh.get_aabb()
		var out: Array = []
		for i in mm.instance_count:
			var xf: Transform3D = mm.get_instance_transform(i)
			var s: Vector3 = xf.basis.get_scale()
			out.append({"o": xf.origin, "w": box.size.x * s.x, "d": box.size.z * s.z,
				"h": box.size.y * s.y, "s": s.x})
		out.sort_custom(func(a, b): return float(a["w"]) * float(a["d"]) > float(b["w"]) * float(b["d"]))
		for r in out:
			print("%s  centre=(%.1f, %.1f)  %.1fx%.1f m  %.2f m tall  scale=%.3f"
				% [String(mmi.name), float(r["o"].x), float(r["o"].z),
					float(r["w"]), float(r["d"]), float(r["h"]), float(r["s"])])
	quit()