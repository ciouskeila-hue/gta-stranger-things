extends SceneTree
## Baseline: which GLBs the placer loads today, into which categories, and how
## many instances the 130 town.json footprints produce from each model.

const PlacerScript := preload("res://scripts/building_placer.gd")


func _initialize() -> void:
	var town: Dictionary = {}
	var f := FileAccess.open("res://data/town.json", FileAccess.READ)
	if f:
		town = JSON.parse_string(f.get_as_text())
		f.close()
	print("town buildings: %d" % (town.get("buildings", []) as Array).size())

	var p := PlacerScript.new()
	get_root().add_child(p)
	# to_scene_* here is the identity-ish mapping world_builder uses; the placer
	# only needs it to compute centres.
	var wb_w := 672.0
	var wb_d := 384.0
	var cbx := func(x: float) -> float: return x - wb_w * 0.5
	var cbz := func(z: float) -> float: return z - wb_d * 0.5
	p.place(town, cbx, cbz)

	var st: Dictionary = p.get_placement_stats()
	print("instances=%d draw_calls=%d collision=%d" % [
		int(st["instances"]), int(st["draw_calls"]), int(st["collision_shapes"])])
	var pm: Dictionary = st["per_model"]
	var keys: Array = pm.keys()
	keys.sort()
	print("--- per model ---")
	for k in keys:
		print("  %s : %d" % [String(k).get_file(), int(pm[k])])
	print("is_active=%s" % str(p.is_active()))
	quit()