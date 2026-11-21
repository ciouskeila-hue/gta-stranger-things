extends SceneTree
func _initialize():
    var lib = ResourceLoader.load("res://assets/anim/uallib.gltf")
    print("uallib class:", lib.get_class() if lib else "null")
    if lib is PackedScene:
        var inst = lib.instantiate()
        var anim_player: AnimationPlayer = inst.find_child("AnimationPlayer", true, false)
        if anim_player:
            print("Animation list in uallib:")
            for a in anim_player.get_animation_list():
                print("  ", a)
    quit()
