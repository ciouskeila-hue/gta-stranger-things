extends SceneTree

func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	root.add_child(inst)

	var skel = inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	var body = skel.get_node("Nancy_Body") as MeshInstance3D
	var m = body.mesh
	var mdt = MeshDataTool.new()
	mdt.create_from_surface(m, 0)
	print("BODY VERTICES COUNT: ", mdt.get_vertex_count())
	var head_verts := []
	for i in range(mdt.get_vertex_count()):
		var v = mdt.get_vertex(i)
		# Face front region: Y between 1.15 and 1.35, Z > 0.05
		if v.y > 1.15 and v.y < 1.35 and v.z > 0.05:
			head_verts.append(v)
	print("FRONT FACE REGION VERTS COUNT: ", head_verts.size())
	if head_verts.size() > 0:
		var ys = []
		var zs = []
		for v in head_verts:
			ys.append(v.y)
			zs.append(v.z)
		print("FRONT FACE Y: min=", ys.min(), " max=", ys.max(), " avg=", ys.reduce(func(accum, val): return accum + val, 0.0) / ys.size())
		print("FRONT FACE Z: min=", zs.min(), " max=", zs.max(), " avg=", zs.reduce(func(accum, val): return accum + val, 0.0) / zs.size())

	# Also find topmost vertices
	var max_y = 0.0
	for i in range(mdt.get_vertex_count()):
		var v = mdt.get_vertex(i)
		if v.y > max_y: max_y = v.y
	print("TOP OF HEAD MAX Y: ", max_y)
	quit(0)
