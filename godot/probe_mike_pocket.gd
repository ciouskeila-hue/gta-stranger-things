extends SceneTree
func _initialize():
    var rig = (load("res://scripts/rig.gd") as GDScript).new()
    for who in ["mike", "hopper", "claudia", "carla"]:
        rig.build(who)
        for side in ["l", "r"]:
            var g = rig.arm_geo[side]
            var sh: Vector3 = g["root"]
            var w: Vector3 = g["rest_wrist"]
            var delta = w - sh
            var pocket = bool(g.get("pocket", false))
            print("%s %s: sh.x=%.3f w.x=%.3f delta.x=%.3f pocket=%s" % [who, side, sh.x, w.x, delta.x, str(pocket)])
    quit()
