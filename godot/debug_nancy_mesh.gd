extends SceneTree

func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	root.add_child(inst)

	var skel = inst.get_node("Nancy_Rig/Skeleton3D") as Skeleton3D
	print("--- SKELETON CHILDREN ---")
	for c in skel.get_children():
		if c is MeshInstance3D:
			var m = c.mesh
			print("MESH: ", c.name, " AABB: ", m.get_aabb(), " POS: ", c.position)
	print("--- BONES ---")
	for b in range(skel.get_bone_count()):
		var bname = skel.get_bone_name(b)
		if "head" in bname.to_lower() or "eye" in bname.to_lower() or "neck" in bname.to_lower():
			print("BONE ", b, ": ", bname, " REST: ", skel.get_bone_rest(b).origin)
	quit(0)
