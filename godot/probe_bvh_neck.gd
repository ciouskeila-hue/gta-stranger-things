extends SceneTree

const BVHLoaderClass = preload("res://scripts/bvh_loader.gd")
const PATH := "res://downloads_test/18_08.bvh"

var _done := false

func _process(_d: float) -> bool:
	if _done:
		return true
	_done = true
	_run()
	return true

func _run() -> void:
	var clip = BVHLoaderClass.load_from_file(PATH)
	var names := ["Hips", "LowerBack", "Spine", "Spine1", "Neck", "Neck1", "Head",
		"LeftArm", "LeftForeArm"]
	for nm in names:
		var ji := int(clip.joint_map.get(nm, -1))
		if ji < 0:
			print(nm, " absent")
			continue
		var lt0: Transform3D = clip.sample_joint_local_transform(ji, 0.0)
		var lt1: Transform3D = clip.sample_joint_local_transform(ji, float(clip.frame_time))
		print("%-12s local f0=%s  f1=%s" % [nm,
			str(lt0.basis.get_euler() * 180.0 / PI),
			str(lt1.basis.get_euler() * 180.0 / PI)])
	quit(0)