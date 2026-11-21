extends SceneTree
func _initialize():
    var rig = Rig.new()
    rig.build("mike")
    rig.play_gesture("explain")
    rig.animate(0.016, 0.0, true, "explain")
    
    var sk = rig.skel
    for side in ["l", "r"]:
        var ua_idx = sk.find_bone(rig.model_bone("upperarm_" + side))
        var la_idx = sk.find_bone(rig.model_bone("lowerarm_" + side))
        var hd_idx = sk.find_bone(rig.model_bone("hand_" + side))
        var ua_p = sk.get_bone_global_pose(ua_idx).origin
        var la_p = sk.get_bone_global_pose(la_idx).origin
        var hd_p = sk.get_bone_global_pose(hd_idx).origin
        print("Side %s pose positions:" % side)
        print("  upperarm: %s" % str(ua_p))
        print("  lowerarm: %s" % str(la_p))
        print("  hand:     %s" % str(hd_p))
        print("  upperarm->lowerarm: %s (len=%.3f)" % [str(la_p - ua_p), (la_p - ua_p).length()])
        print("  lowerarm->hand:     %s (len=%.3f)" % [str(hd_p - la_p), (hd_p - la_p).length()])
    quit()
