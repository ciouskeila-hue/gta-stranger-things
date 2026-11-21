extends SceneTree
## In the isolated render the tree has a canopy; in game it is bare sticks.
## This inspects the actual MultiMesh the forest was built with — its surfaces,
## their materials, transparency mode and scissor — to find what differs.

func _initialize() -> void:
	var ps: PackedScene = load("res://scenes/main.tscn")
	var main: Node3D = ps.instantiate()
	get_root().add_child(main)
	for i in 30:
		await process_frame

	var found := 0
	var stack: Array[Node] = [main]
	while stack.size() > 0:
		var n: Node = stack.pop_back()
		if n is MultiMeshInstance3D:
			var mmi: MultiMeshInstance3D = n
			if String(mmi.name).begins_with("Conifer") or String(mmi.name).begins_with("Broadleaf"):
				if found < 2:
					var m: Mesh = mmi.multimesh.mesh
					print("%s instances=%d surfaces=%d visible=%s" % [
						mmi.name, mmi.multimesh.instance_count, m.get_surface_count(),
						mmi.visible])
					for s in m.get_surface_count():
						var mat := m.surface_get_material(s) as StandardMaterial3D
						if mat == null:
							print("   surf %d: no StandardMaterial3D" % s)
							continue
						print("   surf %d transparency=%d scissor=%.2f cull=%d tex=%s" % [
							s, mat.transparency, mat.alpha_scissor_threshold,
							mat.cull_mode,
							mat.albedo_texture.resource_path if mat.albedo_texture else "none"])
					found += 1
		for c in n.get_children():
			stack.append(c)
	print("checked %d forest multimeshes" % found)
	quit()
