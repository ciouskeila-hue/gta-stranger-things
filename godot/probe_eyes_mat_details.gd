extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	var inst = ps.instantiate()
	var eyes = inst.find_child("Nancy_Eyes", true, false) as MeshInstance3D
	var mat = eyes.get_active_material(0)
	print("Material class: ", mat.get_class())
	print("Material props:")
	for prop in mat.get_property_list():
		if "albedo" in prop.name or "diffuse" in prop.name or "color" in prop.name:
			print("  ", prop.name, " = ", mat.get(prop.name))
	quit()