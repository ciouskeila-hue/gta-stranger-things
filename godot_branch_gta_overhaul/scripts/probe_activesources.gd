extends SceneTree
## Which loaded models can the town's own styles actually reach?
##
## town.json only ever says "block" or "house" (79 + 51). STYLE_CATEGORY then maps
## block -> shop. So after loading, the only categories in play are shop and
## house: every other category — ranch, row, diner, public, narrow, long, tower,
## canopy — is unreachable from the town data and exists solely as a hand-placed
## landmark. This prints which of the 14 loaded models get at least one instance
## from the town loop and which never appear, so "half the library is unused" is
## a count, not an impression.

const MODEL_DIR := "res://assets/buildings/"


func _initialize() -> void:
	var wb_script: GDScript = load("res://scripts/world_builder.gd") as GDScript
	var builder: WorldBuilder = wb_script.new()
	get_root().add_child(builder)
	await process_frame
	await process_frame

	var placer: BuildingPlacer = builder.get_node_or_null("BuildingPlacer")
	var insts: Array[Dictionary] = placer.get_instances()

	var used_town := {}
	var used_lm := {}
	var total := {}
	for rec in insts:
		var p: String = rec["path"]
		total[p] = int(total.get(p, 0)) + 1
		if bool(rec["landmark"]):
			used_lm[p] = int(used_lm.get(p, 0)) + 1
		else:
			used_town[p] = int(used_town.get(p, 0)) + 1

	var keys: Array = total.keys()
	keys.sort()
	print("%-32s %6s %6s %6s" % ["model", "town", "landmark", "total"])
	var unused: Array[String] = []
	for k in keys:
		var kk: String = String(k)
		print("%-32s %6d %6d %6d" % [kk.get_file(), int(used_town.get(kk, 0)),
			int(used_lm.get(kk, 0)), int(total[kk])])
		if int(used_town.get(kk, 0)) == 0 and int(used_lm.get(kk, 0)) == 0:
			unused.append(kk)
	print("")
	print("models with ZERO instances: %d %s" % [unused.size(), str(unused)])
	print("DONE")
	quit(0)