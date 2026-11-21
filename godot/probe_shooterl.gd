extends SceneTree
func _initialize():
    var lib = ResourceLoader.load("res://assets/anim/shooterl.res")
    print("shooterl class:", lib.get_class() if lib else "null")
    if lib is AnimationLibrary:
        print("Animations in shooterl:")
        for a in lib.get_animation_list():
            print("  ", a)
    quit()
