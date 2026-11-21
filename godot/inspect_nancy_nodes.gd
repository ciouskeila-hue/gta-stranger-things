extends SceneTree

func _initialize() -> void:
	var glb = load("res://assets/people/nancy.glb") as PackedScene
	var inst = glb.instantiate()
	print("Root:", inst.name)
	_inspect_node(inst, 0)
	quit(0)

func _inspect_node(node: Node, depth: int) -> void:
	var indent = ""
	for i in range(depth):
		indent += "  "
	var extra = ""
	if node is MeshInstance3D:
		extra = " (MeshInstance3D, mat_count=" + str(node.get_surface_override_material_count()) + ")"
		if node.mesh:
			extra += " [surfaces=" + str(node.mesh.get_surface_count()) + "]"
			for s in range(node.mesh.get_surface_count()):
				var mat = node.get_active_material(s)
				extra += " [s" + str(s) + "=" + (mat.resource_name if mat else "null") + "]"
	print(indent + "- " + node.name + extra)
	for c in node.get_children():
		_inspect_node(c, depth + 1)