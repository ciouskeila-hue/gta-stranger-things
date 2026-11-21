extends SceneTree
func _initialize():
    var rig = Rig.new()
    rig.build("mike")
    rig.play_gesture("explain")
    rig._speaking = true
    rig._arm_blend = 1.0
    rig._hold_blend = 0.0
    rig._t = 1.0
    
    var g = rig._gesture_targets()
    print("Explain gesture targets:")
    for side in ["l", "r"]:
        var root = rig.arm_geo[side]["root"]
        var target = g[side]
        var diff = target - root
        var len_arm = rig.arm_geo[side]["len"]
        var ua = rig.arm_geo[side]["ua"]
        var la = rig.arm_geo[side]["la"]
        print("  side %s: root=%s target=%s diff=%s (dist=%.3f, arm_len=%.3f, ua+la=%.3f)" % [
            side, str(root), str(target), str(diff), diff.length(), len_arm, ua+la
        ])
    quit()
