extends SceneTree
func _initialize():
    var main = load("res://scenes/main.tscn").instantiate()
    get_root().add_child(main)
    for i in 60:
        await process_frame
    var player = main.player
    var rig = player.rig
    var dir = main.director
    
    # Trigger conversation m02
    dir.start_scene("m02")
    for f in 350:
        await process_frame
        if f % 25 == 0:
            var active_speaker = "hero" if dir.talking.get("hero", false) else ("other" if dir.talking.get("other", false) else "none")
            var hero_talk = rig.talking
            var hero_arm_b = rig._arm_blend
            var g = rig.arm_geo.get("r", {})
            var sh = g.get("root", Vector3.ZERO) + rig.body_shift
            var target = rig.get("hang", {}).get("r", Vector3.ZERO)
            print("f=%3d spk=%-5s hero_spk=%-5s arm_blend=%.2f hold_b=%.2f" % [
                f, active_speaker, hero_talk, hero_arm_b, rig._hold_blend
            ])
    quit()
