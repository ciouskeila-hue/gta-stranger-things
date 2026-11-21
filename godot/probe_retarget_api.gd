extends SceneTree
## Does this engine build carry a retarget API, and where? Printed rather than
## assumed: Godot 4.4 added animation retargeting, but whether the release in use
## exposes it on Skeleton3D, AnimationMixer or only at import time decides the
## whole integration plan.
##
##   & $g --path <proj> --headless -s probe_retarget_api.gd

const CLASSES := ["Skeleton3D", "AnimationMixer", "AnimationPlayer", "Animation",
	"BoneMap", "SkeletonProfileHumanoid"]


func _initialize() -> void:
	print("engine=%s" % Engine.get_version_info().string)
	for c in CLASSES:
		var hits: Array = []
		for m in ClassDB.class_get_method_list(c, true):
			var nm := String(m["name"])
			var low := nm.to_lower()
			if low.contains("retarget") or low.contains("bonemap") or low.contains("bone_map") \
					or low.contains("profile"):
				hits.append(nm)
		for p in ClassDB.class_get_property_list(c, true):
			var pn := String(p["name"])
			if pn.to_lower().contains("bonemap") or pn.to_lower().contains("bone_map"):
				hits.append("prop:" + pn)
		print("%-22s %s" % [c, ", ".join(PackedStringArray(hits)) if hits.size() > 0 else "(none)"])
	# Is the humanoid profile itself present, and how many bones does it describe?
	if ClassDB.class_exists("SkeletonProfileHumanoid"):
		var p := SkeletonProfileHumanoid.new()
		print("humanoid profile bones=%d" % p.bone_size)
	quit()