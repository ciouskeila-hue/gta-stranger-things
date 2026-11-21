extends SceneTree
## Are placed buildings the right size for their parcels?
##
## town.json's x/y/w/d are already in MAP METRES, not tiles. Building 0 sits at
## x=195 with roof px 1560..1600, and the atlas is 8 px/m, so 195 m maps to
## 1560 px exactly; its rows are 1 m cells, and world_builder emits wall quads
## with `cells_w = round(bw)` treating bw as metres. The first version of this
## probe multiplied w/d by tileM=4 and compared buildings against lots four
## times too big, so the numbers it printed meant nothing. This version converts
## nothing.
##
## What it measures is what the street view actually depends on: how much of its
## own lot each building covers. A model bigger than its lot overhangs the
## pavement and its neighbours; that is the "giant blank brick wall" look.

func _initialize() -> void:
	var wb_script: GDScript = load("res://scripts/world_builder.gd") as GDScript
	var builder: WorldBuilder = wb_script.new()
	get_root().add_child(builder)
	await process_frame
	await process_frame

	var placer: BuildingPlacer = builder.get_node_or_null("BuildingPlacer")
	if placer == null:
		print("no placer")
		quit(1)
		return

	var insts: Array[Dictionary] = placer.get_instances()
	print("instances: %d" % insts.size())

	# NOTE: builder.world is world3d.json (props/NPCs). The BUILDINGS live in
	# builder.town, which is town.json. Reading .world here produced a 136-entry
	# list of 4 x 4 m objects and two contradictory measurements.
	var town: Dictionary = (builder.get("town") as Dictionary)
	var entries: Array = town.get("buildings", [])

	var ratios: Array[float] = []
	var overflows := 0
	var unders := 0
	var worst_ratio := 0.0
	var worst := ""
	for i in mini(entries.size(), insts.size()):
		var e: Dictionary = entries[i]
		var pw: float = float(e.get("w", 1))
		var pd: float = float(e.get("d", 1))
		var rec: Dictionary = insts[i]
		var xf: Transform3D = rec["transform"]
		var laabb: AABB = rec["aabb"]
		var wx: float = absf(xf.basis.x.x) * laabb.size.x + absf(xf.basis.z.x) * laabb.size.z
		var wz: float = absf(xf.basis.x.z) * laabb.size.x + absf(xf.basis.z.z) * laabb.size.z
		var r: float = maxf(wx / pw, wz / pd)
		ratios.append(r)
		if r > 1.02:
			overflows += 1
		if r < 0.6:
			unders += 1
		if r > worst_ratio:
			worst_ratio = r
			worst = "parcel %.1f x %.1f  building %.1f x %.1f  %s" % [
				pw, pd, wx, wz, String(rec["path"]).get_file()]
		if i < 10:
			print("  parcel %5.1f x %5.1f m  building %5.1f x %5.1f m  coverage %.2f  %s" % [
				pw, pd, wx, wz, r, String(rec["path"]).get_file()])

	ratios.sort()
	print("coverage ratio  p05 %.2f  p50 %.2f  p95 %.2f  max %.2f"
		% [ratios[int(ratios.size() * 0.05)], ratios[int(ratios.size() * 0.5)],
		   ratios[int(ratios.size() * 0.95)], ratios[ratios.size() - 1]])
	print("worst: %s" % worst)
	print("buildings over their lot: %d / %d" % [overflows, insts.size()])
	print("buildings under 60%% of their lot: %d / %d" % [unders, insts.size()])
	print("DONE")
	quit(0)