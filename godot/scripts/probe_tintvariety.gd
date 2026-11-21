extends SceneTree
## Is the town actually getting different colours now?
##
## The old per-(model, tint) group budget was negative and collapsed to 1, so all
## 135 buildings came out in their single imported material. Colour is now per
## instance. The probe reads the colours from the placer's own record, not from
## the MultiMeshes: the dummy renderer behind --headless drops BOTH instance
## transforms and instance colours, so get_instance_color() returns white for
## every building and a check built on it would prove nothing. (The same trap
## made placer_grounded pass falsely until it was switched to _xforms.)


func _initialize() -> void:
	var wb_script: GDScript = load("res://scripts/world_builder.gd") as GDScript
	var builder: WorldBuilder = wb_script.new()
	get_root().add_child(builder)
	await process_frame
	await process_frame

	var placer: BuildingPlacer = builder.get_node_or_null("BuildingPlacer")
	var insts: Array[Dictionary] = placer.get_instances()

	var by_model: Dictionary = {}
	var all_seen: Array[String] = []
	for rec in insts:
		var p: String = String(rec["path"]).get_file()
		var c: Color = rec["tint"]
		var key := "%d,%d,%d" % [int(round(c.r * 255)), int(round(c.g * 255)),
			int(round(c.b * 255))]
		if not all_seen.has(key):
			all_seen.append(key)
		if not by_model.has(p):
			by_model[p] = []
		var list: Array = by_model[p]
		if not list.has(key):
			list.append(key)

	var keys: Array = by_model.keys()
	keys.sort()
	for k in keys:
		var list: Array = by_model[k]
		print("%-32s distinct colours=%2d  %s" % [String(k), list.size(), str(list)])
	print("")
	print("town: %d instances, %d distinct colours" % [insts.size(), all_seen.size()])
	print("DONE")
	quit(0)