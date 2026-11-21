extends SceneTree
## What is drawing the big magenta ellipses on the road?
##
## The cropped ground art has NO ellipses on it, and the only TorusMesh in the
## project is the mission beacon's ring (radius 2.5 m, and only one exists).
## The screenshot shows at least four, each ~25 m across. So something else in
## the scene is drawing them. Enumerate every MeshInstance3D / MultiMeshInstance3D
## with a magenta-ish material or a magenta instance colour, with its transform.

func _initialize() -> void:
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	for i in 30:
		await process_frame

	var hits: Array = []
	_scan(main, hits)
	print("magenta-ish instances: ", hits.size())
	for h in hits:
		print("  ", h)

	# Also dump every MultiMeshInstance3D by name and colour, so we can see what
	# layers exist at all.
	print("--- multimeshes ---")
	_list_mm(main)
	quit(0)


func _magenta(c: Color) -> bool:
	return c.r > 0.35 and c.b > 0.35 and c.g < c.r * 0.65 and c.g < c.b * 0.65


func _scan(n: Node, out: Array) -> void:
	if n is MultiMeshInstance3D:
		var mmi := n as MultiMeshInstance3D
		var mm: MultiMesh = mmi.multimesh
		if mm and mm.use_colors:
			for i in mini(mm.instance_count, 4000):
				var c: Color = mm.get_instance_color(i)
				if _magenta(c):
					out.append("%s[%d] colour=%s xform=%s" % [mmi.name, i, c,
						str(mm.get_instance_transform(i).origin)])
					break
	elif n is MeshInstance3D:
		var mi := n as MeshInstance3D
		var m: Material = mi.material_override
		if m is StandardMaterial3D:
			var sm := m as StandardMaterial3D
			if _magenta(sm.albedo_color):
				out.append("%s mesh=%s colour=%s pos=%s" % [mi.name,
					mi.mesh.get_class() if mi.mesh else "null", sm.albedo_color,
					str(mi.global_position)])
	for c in n.get_children():
		_scan(c, out)


func _list_mm(n: Node) -> void:
	if n is MultiMeshInstance3D:
		var mmi := n as MultiMeshInstance3D
		var mm: MultiMesh = mmi.multimesh
		var c0 := Color.BLACK
		if mm and mm.use_colors and mm.instance_count > 0:
			c0 = mm.get_instance_color(0)
		print("  %s count=%d color0=%s mesh=%s" % [mmi.name,
			mm.instance_count if mm else -1, c0,
			mm.mesh.get_class() if mm and mm.mesh else "null"])
	for c in n.get_children():
		_list_mm(c)