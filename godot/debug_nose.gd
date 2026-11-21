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

	var nose_tip := Vector3.ZERO
	var max_z := -999.0
	for i in range(mdt.get_vertex_count()):
		var v = mdt.get_vertex(i)
		if v.y > 1.0 and v.z > max_z and abs(v.x) < 0.02:
			max_z = v.z
			nose_tip = v
	print("NOSE TIP (highest Z in face): ", nose_tip)
	quit(0)
