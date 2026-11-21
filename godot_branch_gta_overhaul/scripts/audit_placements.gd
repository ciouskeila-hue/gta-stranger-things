extends SceneTree
## Audit probe: run the real BuildingPlacer over the real world3d.json and report
## which model landed on which parcel, at what scale and height. Read-only.

const PlacerScript := preload("res://scripts/building_placer.gd")

const STYLES := ["house", "block", "shop", "public", "diner", "ranch", "row",
	"narrow", "long", "tower", "industrial"]


func _initialize() -> void:
	var f := FileAccess.open("res://data/town.json", FileAccess.READ)
	if f == null:
		print("CANNOT OPEN town.json")
		quit()
		return
	var town: Dictionary = JSON.parse_string(f.get_as_text())
	f.close()
	var entries: Array = town.get("buildings", [])
	print("parcels: %d" % entries.size())

	var p := PlacerScript.new()
	get_root().add_child(p)
	var wb_w := float(town.get("worldW", 672))
	var wb_d := float(town.get("worldD", 384))
	var cbx := func(x: float) -> float: return x - wb_w * 0.5
	var cbz := func(z: float) -> float: return z - wb_d * 0.5
	p.place(town, cbx, cbz)

	var st: Dictionary = p.get_placement_stats()
	print("instances=%d draw_calls=%d collision=%d" % [
		int(st["instances"]), int(st["draw_calls"]), int(st["collision_shapes"])])
	var pm: Dictionary = st["per_model"]
	var keys: Array = pm.keys()
	keys.sort()
	print("--- per model instances ---")
	var total := 0
	for k in keys:
		print("  %-28s %d" % [String(k).get_file(), int(pm[k])])
		total += int(pm[k])
	print("  total %d" % total)

	# Walk the placed MultiMeshes and recover each instance's transform, so the
	# audit can print the ACTUAL height and footprint the player will see.
	var root: Node3D = null
	for c in p.get_children():
		if c is Node3D and String(c.name) == "InstancedBuildings":
			root = c as Node3D
	if root == null:
		print("no InstancedBuildings root")
		quit()
		return
	print("--- per placement (model, h, w x d) ---")
	var rows: Array = []
	for c in root.get_children():
		if not (c is MultiMeshInstance3D):
			continue
		var mmi := c as MultiMeshInstance3D
		var mm: MultiMesh = mmi.multimesh
		if mm == null:
			continue
		var mesh: Mesh = mm.mesh
		var box: AABB = mesh.get_aabb()
		for i in mm.instance_count:
			var xf: Transform3D = mm.get_instance_transform(i)
			var sc: Vector3 = xf.basis.get_scale()
			var wsize: Vector3 = box.size * sc
			rows.append({
				"h": wsize.y, "w": wsize.x, "d": wsize.z,
				"y": xf.origin.y,
				"src": String(mmi.name),
			})
	rows.sort_custom(func(a, b): return float(a["h"]) > float(b["h"]))
	print("  tallest 10 placed:")
	for r in rows.slice(0, 10):
		print("    %5.1f m tall  %5.1f x %5.1f m   origin y=%.2f  %s" % [
			float(r["h"]), float(r["w"]), float(r["d"]), float(r["y"]), String(r["src"])])
	print("  shortest 5 placed:")
	for r in rows.slice(max(0, rows.size() - 5)):
		print("    %5.1f m tall  %5.1f x %5.1f m   origin y=%.2f  %s" % [
			float(r["h"]), float(r["w"]), float(r["d"]), float(r["y"]), String(r["src"])])

	# Grounding: the lowest vertex of every instance must be at y = 0.
	var floaters := 0
	var sunk := 0
	for c in root.get_children():
		if not (c is MultiMeshInstance3D):
			continue
		var mmi := c as MultiMeshInstance3D
		var mm: MultiMesh = mmi.multimesh
		if mm == null:
			continue
		var box: AABB = mm.mesh.get_aabb()
		for i in mm.instance_count:
			var xf: Transform3D = mm.get_instance_transform(i)
			var ymin: float = xf.origin.y + box.position.y * xf.basis.get_scale().y
			if ymin > 0.05:
				floaters += 1
			elif ymin < -0.05:
				sunk += 1
	print("--- grounding ---")
	print("  instances whose base is above y=0 by >5cm: %d" % floaters)
	print("  instances whose base is below y=0 by >5cm: %d" % sunk)
	quit()