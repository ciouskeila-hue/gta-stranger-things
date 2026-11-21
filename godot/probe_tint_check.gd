extends SceneTree
func _initialize():
    var dir_script = load("res://scripts/director.gd")
    var d = Node.new()
    d.set_script(dir_script)
    var r = Rig.new()
    r.build("eleven")
    var mi = r.find_child("rp_claudia_rigged_002_geo", true, false)
    print("Original mat_override:", mi.material_override)
    d.call("_tint", r, "乔伊斯")
    print("After tint mat_override:", mi.material_override)
    if mi.material_override:
        print("  albedo_color:", mi.material_override.albedo_color)
        print("  albedo_texture:", mi.material_override.albedo_texture)
    quit()
