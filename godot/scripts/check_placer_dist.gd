extends SceneTree
## Measures the two things that decide whether the instanced town looks right,
## on the REAL town.json, and prints both so neither has to be assumed:
##
##  1. SHAPE MATCH. For each building, the log-distance between its parcel
##     aspect (ew/ed) and the chosen model's measured aspect. Rotation is
##     discounted, because the placer only turns in 90 degree steps.
##
##  2. FOOTPRINT COVERAGE. A model fitted by `min(w/msx, d/msz)` and then
##     clamped at max_scale can be far smaller than the parcel it was placed in.
##     A 0.87 m prototype model in a 30 m parcel renders as a doll house in a
##     field. Coverage = placed model area / parcel area exposes that, which no
##     existing assertion looks at.

var _main: Node3D


func _initialize() -> void:
	var vp := SubViewport.new()
	vp.size = Vector2i(320, 200)
	vp.own_world_3d = true
	get_root().add_child(vp)
	var ps: PackedScene = load("res://scenes/main.tscn")
	_main = ps.instantiate()
	vp.add_child(_main)
	for i in 90:
		await process_frame

	var wb: WorldBuilder = _main.get("builder") as WorldBuilder
	var placer: Node = wb.get_node_or_null("BuildingPlacer")
	if placer == null:
		print("DIST RESULT: FAIL no placer")
		quit()
		return

	var stats: Dictionary = placer.get_placement_stats()
	var per_model: Dictionary = stats.get("per_model", {})
	var models: Dictionary = placer.get("_models")
	var lo: float = float(placer.get("min_scale"))
	var hi: float = float(placer.get("max_scale"))

	var entries: Array = wb.town.get("buildings", [])
	var worst_shape: Array = []      # [dist, building id, model]
	var worst_cover: Array = []      # [coverage, building id, model]
	var placed_by_model: Dictionary = {}
	var cover_sum: Dictionary = {}
	var cover_n: Dictionary = {}
	var dist_sum := 0.0
	var dist_over_1 := 0              # log-distance > 1.0 (wrong elongation class)

	for i in entries.size():
		var e: Dictionary = entries[i]
		var ew: float = maxf(0.5, float(e.get("w", 1.0)))
		var ed: float = maxf(0.5, float(e.get("d", 1.0)))
		var style: String = String(e.get("style", "house"))
		var id: int = int(e.get("id", i))
		var bhash: int = absi(id * 2654435761)
		var aspect: float = ew / maxf(0.001, ed)
		var pick: String = placer.call("_pick_path", style, bhash >> 5, aspect)
		if pick == "":
			continue
		placed_by_model[pick] = int(placed_by_model.get(pick, 0)) + 1

		var prep: Dictionary = models[pick]
		var b: AABB = prep["aabb"]
		var msx: float = b.size.x
		var msz: float = b.size.z
		var ma: float = msx / maxf(0.001, msz)

		# Same log-space, rotation-invariant distance the picker minimises.
		var la: float = log(maxf(0.001, aspect))
		var lm: float = log(maxf(0.001, ma))
		var dist: float = minf(absf(la - lm), absf(la + lm))
		dist_sum += dist
		if dist > 1.0:
			dist_over_1 += 1
		worst_shape.append([dist, id, pick])

		# Reproduce the placer's fit and clamp to measure real coverage.
		var quarter: int = bhash % 4
		var even: bool = (quarter % 2) == 0
		var fit_x: float = ew if even else ed
		var fit_z: float = ed if even else ew
		var s: float = clampf(minf(fit_x / msx, fit_z / msz), lo, hi)
		var cover: float = ((msx * s) * (msz * s)) / maxf(1.0, ew * ed)
		cover_sum[pick] = float(cover_sum.get(pick, 0.0)) + cover
		cover_n[pick] = int(cover_n.get(pick, 0)) + 1
		worst_cover.append([cover, id, pick])

	worst_shape.sort_custom(func(x, y): return float(x[0]) > float(y[0]))
	worst_cover.sort_custom(func(x, y): return float(x[0]) < float(y[0]))

	print("--- per model: instances, measured w/d aspect, mean footprint coverage ---")
	var keys: Array = per_model.keys()
	keys.sort()
	for k in keys:
		var kp: String = String(k)
		var kb: AABB = (models[kp] as Dictionary)["aabb"]
		var n: int = int(cover_n.get(kp, 0))
		var mean: float = float(cover_sum.get(kp, 0.0)) / maxf(1.0, float(n))
		print("  %-32s n=%-3d %5.2f x %4.2f m  aspect=%4.2f  coverage=%.0f%%" % [
			kp.get_file(), int(per_model[kp]), kb.size.x, kb.size.z,
			kb.size.x / maxf(0.001, kb.size.z), mean * 100.0])

	print("--- worst shape mismatches (log-distance, 0 = perfect) ---")
	for i in mini(6, worst_shape.size()):
		var w: Array = worst_shape[i]
		print("  dist=%.2f  building %d -> %s" % [float(w[0]), int(w[1]), String(w[2]).get_file()])

	print("--- worst footprint coverage (1.0 = model fills parcel) ---")
	for i in mini(6, worst_cover.size()):
		var w: Array = worst_cover[i]
		print("  cover=%.1f%%  building %d -> %s" % [float(w[0]) * 100.0, int(w[1]), String(w[2]).get_file()])

	var used: int = per_model.size()
	var loaded: int = models.size()
	print("DIST RESULT: OK instances=%d models_loaded=%d models_used=%d draw_calls=%d mean_shape_dist=%.2f over_1.0=%d/%d" % [
		int(stats.get("instances", 0)), loaded, used,
		int(stats.get("draw_calls", 0)), dist_sum / maxf(1.0, float(entries.size())),
		dist_over_1, entries.size()])
	quit()