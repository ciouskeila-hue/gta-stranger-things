extends SceneTree
func _initialize():
    print("=== INSPECT RetargetModifier3D & SkeletonProfileHumanoid ===")
    if ClassDB.class_exists("RetargetModifier3D"):
        print("--- RetargetModifier3D methods ---")
        for m in ClassDB.class_get_method_list("RetargetModifier3D"):
            print("  RetargetModifier3D::", m.name)
        print("--- RetargetModifier3D properties ---")
        for p in ClassDB.class_get_property_list("RetargetModifier3D"):
            print("  prop:", p.name, "type:", p.type)

    if ClassDB.class_exists("SkeletonProfileHumanoid"):
        var prof = SkeletonProfileHumanoid.new()
        print("Profile bone count:", prof.bone_size)
        print("Group count:", prof.group_size)
    quit()
