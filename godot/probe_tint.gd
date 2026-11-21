extends SceneTree
## What ACTUALLY happens to a rig's materials when `_tint` runs?
##
## The cast render (`shots/cast/`) still showed three identical bodies after the
## tint was added, and eyeballing a 700-px JPEG cannot tell "the multiply is too
## subtle" from "material_override was never applied". This prints the material
## class, the albedo before and after, and whether the override is set.

var _main: Node3D


func _initialize() -> void:
	_main = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	get_root().add_child(_main)
	await _run()
	quit()


func _run() -> void:
	for i in 45:
		await process_frame
	_main.call("freeze_quality", 0.45, 2)
	var d = _main.director
	for id in ["carla", "hopper", "eleven", "mike"]:
		var r: Node3D = _main.player.rig
		var probe := Rig.new()
		probe.build(id)
		_main.world.add_child(probe)
		await process_frame
		print("=== %s  tint=%s" % [id, str(d.call("_body_tint", "达斯汀"))])
		_dump(probe, d)
		probe.queue_free()
		await process_frame
		break


func _dump(r: Node3D, d) -> void:
	var stack: Array = [r]
	var n_mi := 0
	var n_std := 0
	var n_other := 0
	while not stack.is_empty():
		var n: Node = stack.pop_back()
		if n is MeshInstance3D:
			n_mi += 1
			var mi: MeshInstance3D = n
			if mi.mesh == null:
				continue
			print("  MI '%s' surfaces=%d override=%s" % [
				mi.name, mi.mesh.get_surface_count(),
				"none" if mi.material_override == null else mi.material_override.get_class()])
			for si in mi.mesh.get_surface_count():
				var m := mi.mesh.surface_get_material(si)
				if m == null:
					print("    s%d <null>" % si)
					continue
				if m is StandardMaterial3D:
					n_std += 1
					print("    s%d STD albedo=%s" % [si, str((m as StandardMaterial3D).albedo_color)])
				else:
					n_other += 1
					print("    s%d %s" % [si, m.get_class()])
		for c in n.get_children():
			stack.append(c)
	print("  meshes=%d std=%d other=%d" % [n_mi, n_std, n_other])
	d.call("_tint", r, "达斯汀")
	var stack2: Array = [r]
	while not stack2.is_empty():
		var n2: Node = stack2.pop_back()
		if n2 is MeshInstance3D:
			var mi2: MeshInstance3D = n2
			var ov := mi2.material_override
			print("  AFTER '%s' override=%s%s" % [
				mi2.name, "none" if ov == null else ov.get_class(),
				"" if ov == null else " albedo=" + str((ov as StandardMaterial3D).albedo_color)])
		for c in n2.get_children():
			stack2.append(c)