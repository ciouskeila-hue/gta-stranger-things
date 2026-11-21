extends SceneTree
func _initialize():
    var dir_script = load("res://scripts/director.gd")
    print("FILL_ENERGY = ", dir_script.FILL_ENERGY)
    print("FILL2_ENERGY = ", dir_script.FILL2_ENERGY)
    quit()
