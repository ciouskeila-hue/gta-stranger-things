extends SceneTree
## What scale does each parcel actually need?
##
## The placer fits a model to its parcel with
##     s = clampf(min(fit_x/msx, fit_z/msz), min_scale, max_scale)
## and min_scale is 0.6. town.json's parcels are mostly 4 x 4 m to 16 x 16 m
## (x/y/w/d are METRES: parcel 0 is x=195,w=5 and its roof patch is 40 px wide at
## 8 px/m), while the models are 11 x 9 up to 45 x 14. So the floor is what makes
## 91 of 135 buildings bigger than their own lot. This prints the UNCLAMPED fit
## scale for every parcel so the right floor is a measurement instead of a guess.

const MODEL_DIR := "res://assets/buildings/"


func _initialize() -> void:
	var wb_script: GDScript = load("res://scripts/world_builder.gd") as GDScript
	var builder: WorldBuilder = wb_script.new()
	get_root().add_child(builder)
	await process_frame
	await process_frame

	var placer: BuildingPlacer = builder.get_node_or_null("BuildingPlacer")
	var insts: Array[Dictionary] = placer.get_instances()
	var town: Dictionary = (builder.get("town") as Dictionary)
	var entries: Array = town.get("buildings", [])

	var scales: Array[float] = []
	var at_floor := 0
	for i in mini(entries.size(), insts.size()):
		var e: Dictionary = entries[i]
		var pw: float = float(e.get("w", 1))
		var pd: float = float(e.get("d", 1))
		var rec: Dictionary = insts[i]
		var laabb: AABB = rec["aabb"]
		var hx: float = absf((rec["transform"] as Transform3D).basis.x.x) / maxf(0.001, absf(((rec["transform"] as Transform3D).basis.x.x)))
		# Recover the scale the placer used, then the unclamped one.
		var used: float = (rec["transform"] as Transform3D).basis.x.length()
		var yaw: float = (rec["transform"] as Transform3D).basis.get_euler().y
		var even: bool = fposmod(yaw, PI) < 0.01 or absf(fposmod(yaw, PI) - PI) < 0.01
		var fit_x: float = pw if even else pd
		var fit_z: float = pd if even else pw
		var want: float = minf(fit_x / laabb.size.x, fit_z / laabb.size.z)
		scales.append(want)
		if absf(used - 0.6) < 0.01:
			at_floor += 1

	scales.sort()
	var n := scales.size()
	print("unclamped fit scale over %d parcels" % n)
	print("  p01 %.2f  p05 %.2f  p10 %.2f  p25 %.2f  p50 %.2f  p75 %.2f  p95 %.2f  max %.2f"
		% [scales[int(n * 0.01)], scales[int(n * 0.05)], scales[int(n * 0.10)],
		   scales[int(n * 0.25)], scales[int(n * 0.50)], scales[int(n * 0.75)],
		   scales[int(n * 0.95)], scales[n - 1]])
	var buckets := {"<0.20": 0, "0.20-0.35": 0, "0.35-0.50": 0, "0.50-0.70": 0, ">0.70": 0}
	for s in scales:
		if s < 0.20:
			buckets["<0.20"] += 1
		elif s < 0.35:
			buckets["0.20-0.35"] += 1
		elif s < 0.50:
			buckets["0.35-0.50"] += 1
		elif s < 0.70:
			buckets["0.50-0.70"] += 1
		else:
			buckets[">0.70"] += 1
	for k in buckets.keys():
		print("  %-10s %3d" % [k, buckets[k]])
	print("currently sitting at the 0.6 floor: %d of %d" % [at_floor, n])
	print("DONE")
	quit(0)