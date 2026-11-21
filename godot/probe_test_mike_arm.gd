extends SceneTree
func _initialize():
	var rig_script = load("res://scripts/rig.gd") as GDScript
	var m = rig_script.new()
	m.build("mike")
	print("mike arm_geo: ")
	print("l: ", m.arm_geo.get("l"))
	print("r: ", m.arm_geo.get("r"))
	print("stand_x: ", m._stand_x)
	quit()
