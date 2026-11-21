extends SceneTree
## Debug: does the MultiMesh actually carry the transforms the placer wrote?

const PlacerScript := preload("res://scripts/building_placer.gd")


func _initialize() -> void:
	var f := FileAccess.open("res://data/town.json", FileAccess.READ)
	var town: Dictionary = JSON.parse_string(f.get_as_text())
	f.close()

	var p = PlacerScript.new()
	get_root().add_child(p)
	var wb_w := float(town.get("worldW", 672))
	var wb_d := float(town.get("worldD", 384))
	var cbx := func(x: float) -> float: return x - wb_w * 0.5
	var cbz := func(z: float) -> float: return z - wb_d * 0.5
	p.place(town, cbx, cbz)
	print("instances: %d  collision: %d" % [p.placed_count, p.get_placement_stats().get("collision_shapes", -1)])
	print("LANDMARKS: %d" % PlacerScript.LANDMARKS.size())
	for lm_v in PlacerScript.LANDMARKS:
		var lm: Dictionary = lm_v
		print("  LM %s (%d,%d) %sx%s yaw=%s" % [
			String(lm.get("file", "")), int(lm.get("x", 0.0)), int(lm.get("y", 0.0)),
			str(lm.get("w", 0.0)), str(lm.get("d", 0.0)), str(lm.get("yaw", 0.0))])

	var root: Node3D = null
	for c in p.get_children():
		if c is Node3D and String(c.name) == "InstancedBuildings":
			root = c as Node3D
	print("root: %s  children: %d" % [str(root), root.get_child_count() if root else -1])
	for c in root.get_children():
		var nm := String(c.name)
		if not (c is MultiMeshInstance3D):
			print("  non-MMI child: %s (%s)" % [nm, c.get_class()])
			continue
		var mmi := c as MultiMeshInstance3D
		var mm: MultiMesh = mmi.multimesh
		print("  %s count=%d fmt=%d mesh=%s aabb=%s" % [
			nm, mm.instance_count, mm.transform_format, str(mm.mesh),
			str(mm.mesh.get_aabb()) if mm.mesh else "null"])
		for i in mini(mm.instance_count, 2):
			print("     t%d = %s" % [i, str(mm.get_instance_transform(i))])
	quit()