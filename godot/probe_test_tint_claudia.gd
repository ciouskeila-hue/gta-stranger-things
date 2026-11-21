extends SceneTree
func _initialize():
    var dir_script = load("res://scripts/director.gd")
    var d = Node.new()
    d.set_script(dir_script)
    var r = Rig.new()
    r.build("eleven")
    var mi = r.find_child("rp_claudia_rigged_002_geo", true, false)
    d.call("_tint", r, "乔伊斯")
    print("Tint albedo_color:", mi.material_override.albedo_color)
    quit()
