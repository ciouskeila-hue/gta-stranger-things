extends SceneTree
func _initialize():
    var dir_script = load("res://scripts/director.gd")
    var lines = [
        "拜尔斯家的门开着，屋里每盏灯都亮着。",
        "他昨晚没回来。书包在家里，单车不见了。",
        "他走的是米尔克伍德那条路。",
        "那条路我走过一千遍，他连那条路都没走完。"
    ]
    for l in lines:
        var g_hero = dir_script.gesture_for("麦克", l)
        var g_joyce = dir_script.gesture_for("乔伊斯", l)
        print("Line: %-25s -> Mike: %-12s Joyce: %-12s" % [l.substr(0, 12), g_hero, g_joyce])
    quit()
