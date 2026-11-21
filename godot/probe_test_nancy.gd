extends SceneTree
func _initialize():
	var scn = load("res://assets/people/nancy.glb").instantiate()
	print("Nancy root: ", scn.name)
	for c in scn.get_children():
		print("Child: ", c.name, " (", c.get_class(), ")")
		for gc in c.get_children():
			print("  Grandchild: ", gc.name, " (", gc.get_class(), ")")
	quit()
