extends SceneTree
## Dump the actual BoneMap API in this build. Guessing method names cost two runs
## already; ClassDB is the authority.

func _initialize() -> void:
	for cls in ["BoneMap", "SkeletonProfile", "RetargetModifier3D", "SkeletonModifier3D"]:
		print("=== " + cls)
		for m in ClassDB.class_get_method_list(cls, true):
			var args := []
			for a in m["args"]:
				args.append("%s: %s" % [a["name"], a["type"]])
			print("  %s(%s) -> %s" % [m["name"], ", ".join(args), m["return"]["type"]])
		for p in ClassDB.class_get_property_list(cls, true):
			print("  prop %s : %s" % [p["name"], p["type"]])
	quit()