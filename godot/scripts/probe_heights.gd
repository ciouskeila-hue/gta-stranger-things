extends SceneTree
## Does fitting buildings into their lots make them dollhouses?
##
## Lowering min_scale from 0.6 to 0.30 fixes the overlap (68 buildings wider than
## their lot -> 23), but a scale is only half the story: a 4 x 4 m parcel now
## fits an 11 x 9 house at 0.36, and if that makes the eaves 2.5 m the street
## trades a wall in your face for a shed. This measures the resulting HEIGHT and
## floor area of all 135 placements, plus how many are below human height.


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

	var hs: Array[float] = []
	var tiny := 0
	var huge := 0
	for i in insts.size():
		var rec: Dictionary = insts[i]
		var xf: Transform3D = rec["transform"]
		var laabb: AABB = rec["aabb"]
		var h: float = laabb.size.y * xf.basis.y.length()
		hs.append(h)
		if h < 2.4:
			tiny += 1
		if h > 12.0:
			huge += 1
	hs.sort()
	var n := hs.size()
	print("building height m  p05 %.1f  p25 %.1f  p50 %.1f  p75 %.1f  p95 %.1f  max %.1f"
		% [hs[int(n * 0.05)], hs[int(n * 0.25)], hs[int(n * 0.50)],
		   hs[int(n * 0.75)], hs[int(n * 0.95)], hs[n - 1]])
	print("below 2.4 m (shorter than a room): %d" % tiny)
	print("above 12 m: %d" % huge)
	print("DONE")
	quit(0)