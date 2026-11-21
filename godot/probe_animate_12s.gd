extends SceneTree
func _initialize():
    var rig = Rig.new()
    rig.build("mike")
    
    # Simulate cutscene: call animate over 12 seconds with dt=0.033
    var t = 0.0
    for i in 400:
        t += 0.033
        var spk = (t > 3.0 and t < 8.0) or (t > 11.0)
        rig.animate(0.033, 0.0, spk, "explain")
        if t >= 11.0 and t <= 13.5:
            var sk = rig.skel
            var ua_r = sk.find_bone(rig.model_bone("upperarm_r"))
            var la_r = sk.find_bone(rig.model_bone("lowerarm_r"))
            var hd_r = sk.find_bone(rig.model_bone("hand_r"))
            var p_ua = sk.get_bone_global_pose(ua_r).origin
            var p_la = sk.get_bone_global_pose(la_r).origin
            var p_hd = sk.get_bone_global_pose(hd_r).origin
            if i % 10 == 0:
                print("t=%.2f arm_blend=%.2f la_pos=%s hd_pos=%s" % [
                    t, rig._arm_blend, str(p_la), str(p_hd)
                ])
    quit()
