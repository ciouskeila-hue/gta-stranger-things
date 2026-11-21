extends SceneTree
func _initialize():
    var rig = (load("res://scripts/rig.gd") as GDScript).new()
    rig.build("mike")
    rig.play_action("talk")
    var sk: Skeleton3D = rig.get("skel")
    print("mike _mc_bind count:", rig.get("_mc_bind").size())
    for p in rig.get("_mc_bind"):
        var d: int = int(p[1])
        var bname := sk.get_bone_name(d)
        var key: String = String(p[2])
        print("mc_bind: bone=%s key=%s" % [bname, key])
    quit()
