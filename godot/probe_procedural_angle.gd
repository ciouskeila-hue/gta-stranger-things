extends SceneTree
func _initialize():
    var rig = (load("res://scripts/rig.gd") as GDScript).new()
    rig.build("mike")
    # WITHOUT mocap action - purely procedural dialogue
    rig.stop_mocap()
    rig.set("_speaking", true)
    rig.set("_gesture", "explain")
    for i in 60:
        rig.call("animate", 1.0 / 60.0, 0.0, true, "explain")
    var sk: Skeleton3D = rig.get("skel")
    for side in ["l", "r"]:
        var bname = "upperarm_" + side
        var bi = sk.find_bone(bname)
        var p = sk.get_bone_global_pose(bi)
        var r = sk.get_bone_global_rest(bi)
        var dev = p.basis * r.basis.inverse()
        var q = dev.get_rotation_quaternion()
        var ang = rad_to_deg(2.0 * acos(clampf(q.w, -1.0, 1.0)))
        print("Procedural %s upperarm deflection: %.1f deg" % [side, ang])
    quit()
