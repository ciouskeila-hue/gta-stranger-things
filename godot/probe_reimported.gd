extends SceneTree
func _initialize() -> void:
	var ps = load("res://assets/people/nancy.glb") as PackedScene
	print("ps loaded: ", ps != null)
	if ps:
		var inst = ps.instantiate()
		print("inst instantiated: ", inst != null)
		for c in inst.get_node("Nancy_Rig/Skeleton3D").get_children():
			print("Child: ", c.name, " aabb=", (c as MeshInstance3D).mesh.get_aabb() if c is MeshInstance3D and (c as MeshInstance3D).mesh else "no mesh")
	quit()