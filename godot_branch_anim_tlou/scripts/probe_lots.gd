extends SceneTree
## How big are town.json's parcels, and could neighbours be merged into lots
## that can actually hold a building?
##
## The placer's fit is s = min(lot_w/model_w, lot_d/model_d). Measured across the
## 135 placements, the UNCLAMPED scale is p50 0.36 and 69 of 135 are pinned at the
## 0.6 floor, i.e. 91 buildings are wider than their own lot. A building bigger
## than its lot overhangs its neighbours and the pavement — which is what a
## street of blank brick walls at nose height looks like.
##
## Before changing anything, this prints:
##   1. the parcel area distribution, so "4 x 4 m" is not an assumption;
##   2. how many parcels share an edge with a same-style neighbour, and what the
##      merged lot would be — the APK draws a row of shops as several adjacent
##      roof patches, so merging them is faithful, not a redesign.

func _initialize() -> void:
	var wb_script: GDScript = load("res://scripts/world_builder.gd") as GDScript
	var builder: WorldBuilder = wb_script.new()
	get_root().add_child(builder)
	await process_frame
	await process_frame

	var town: Dictionary = (builder.get("town") as Dictionary)
	var entries: Array = town.get("buildings", [])
	print("parcels: %d" % entries.size())

	var areas: Array[float] = []
	var dims := {}
	for e in entries:
		var w: float = float(e.get("w", 1))
		var d: float = float(e.get("d", 1))
		areas.append(w * d)
		var key := "%d x %d" % [int(w), int(d)]
		dims[key] = int(dims.get(key, 0)) + 1
	areas.sort()
	var n := areas.size()
	print("parcel area m2  p05 %.0f  p25 %.0f  p50 %.0f  p75 %.0f  p95 %.0f  max %.0f"
		% [areas[int(n * 0.05)], areas[int(n * 0.25)], areas[int(n * 0.50)],
		   areas[int(n * 0.75)], areas[int(n * 0.95)], areas[n - 1]])
	var small := 0
	for a in areas:
		if a <= 16.0:
			small += 1
	print("parcels of 16 m2 or less: %d of %d (%.0f%%)" % [small, n, 100.0 * small / n])
	print("top 12 footprints:")
	var dk: Array = dims.keys()
	dk.sort()
	var pairs: Array = []
	for k in dk:
		pairs.append([int(dims[k]), String(k)])
	pairs.sort_custom(func(a, b): return int(a[0]) > int(b[0]))
	for i in mini(12, pairs.size()):
		print("  %-12s %3d parcels" % [String(pairs[i][1]), int(pairs[i][0])])

	# Adjacency: do parcels touch edge-to-edge (within one 1 m cell)?
	var touches := 0
	var mergeable := 0
	for i in entries.size():
		var a: Dictionary = entries[i]
		var ax: float = float(a.get("x", 0)); var ay: float = float(a.get("y", 0))
		var aw: float = float(a.get("w", 1)); var ad: float = float(a.get("d", 1))
		var hit_same := false
		var hit_any := false
		for j in entries.size():
			if i == j:
				continue
			var b: Dictionary = entries[j]
			var bx: float = float(b.get("x", 0)); var by: float = float(b.get("y", 0))
			var bw: float = float(b.get("w", 1)); var bd: float = float(b.get("d", 1))
			var ox: float = minf(ax + aw, bx + bw) - maxf(ax, bx)
			var oy: float = minf(ay + ad, by + bd) - maxf(ay, by)
			# Touching = overlapping on one axis and within 1 m on the other.
			var adjacent: bool = (ox > 0.5 and oy >= -1.0 and oy <= 1.0)
			adjacent = adjacent or (oy > 0.5 and ox >= -1.0 and ox <= 1.0)
			if adjacent:
				hit_any = true
				if String(a.get("style", "")) == String(b.get("style", "")):
					hit_same = true
		if hit_any:
			touches += 1
		if hit_same:
			mergeable += 1
	print("parcels touching another parcel: %d" % touches)
	print("parcels touching a SAME-STYLE parcel (mergeable): %d" % mergeable)
	print("DONE")
	quit(0)