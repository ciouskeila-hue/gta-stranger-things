extends SceneTree
func _initialize():
    print("=== GODOT 4.7.2 ANIMATION & RETARGET API PROBE ===")
    var classes = [
        "Skeleton3D", "BoneMap", "SkeletonProfileHumanoid", "SkeletonModifier3D",
        "AnimationNodeStateMachine", "AnimationTree", "RetargetModifier3D",
        "XRHandModifier3D", "SkeletonIK3D", "PhysicalBone3D"
    ]
    for c in classes:
        print("ClassExists: %-25s -> %s" % [c, ClassDB.class_exists(c)])
    
    # Check BoneMap methods
    if ClassDB.class_exists("BoneMap"):
        print("\n--- BoneMap methods ---")
        for m in ClassDB.class_get_method_list("BoneMap"):
            print("  BoneMap::", m.name)

    # Check Skeleton3D methods for retarget / profile
    if ClassDB.class_exists("Skeleton3D"):
        print("\n--- Skeleton3D profile/retarget methods ---")
        for m in ClassDB.class_get_method_list("Skeleton3D"):
            if "profile" in m.name or "retarget" in m.name or "modifier" in m.name:
                print("  Skeleton3D::", m.name)

    quit()
