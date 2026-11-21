extends SceneTree
func _initialize():
    var main = load("res://scenes/main.tscn").instantiate()
    get_root().add_child(main)
    for i in 60:
        await process_frame
    var player = main.player
    var rig = player.rig
    var slots = Humanoid.resolve(rig.skel)
    print("Mike skeleton humanoid mapped slots count: ", slots.size())
    for k in slots.keys():
        print("  slot: %-20s -> %s" % [k, slots[k]])
    quit()
