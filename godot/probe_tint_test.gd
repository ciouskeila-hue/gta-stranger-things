extends SceneTree
func _initialize():
    var dir_script = load("res://scripts/director.gd")
    print("Director script loaded:", dir_script != null)
    var tint = dir_script._body_tint("乔伊斯")
    print("Joyce tint:", tint)
    var rig_for = dir_script._rig_for("乔伊斯")
    print("Joyce rig_for:", rig_for)
    quit()
