extends SceneTree
func _initialize():
    var dir_script = load("res://scripts/director.gd")
    print("Director loaded: ", dir_script != null)
    var bodies = dir_script._assign_bodies(["乔伊斯"], "mike")
    print("m02 bodies assigned: ", bodies)
    quit()
