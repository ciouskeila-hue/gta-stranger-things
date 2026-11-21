extends SceneTree
## Raw channel values for one joint around a frame, plus the local delta each
## frame produces. Written to settle WHY the spike repair did not fire: either
## the channel values themselves leap (a real capture glitch, repairable by
## interpolation) or the composition of smooth-looking values produces a leap
## (gimbal, not repairable the same way).

const BVHLoaderClass = preload("res://scripts/bvh_loader.gd")
const DIRECTORY := "res://downloads_test/bvh_batch/"

var _done := false

func _process(_d: float) -> bool:
	if _done:
		return true
	_done = true
	_run()
	return true

func _run() -> void:
	var cases := [
		["80_48.bvh", "LeftArm", 713],
		["18_10.bvh", "LeftArm", 1653],
		["138_14.bvh", "LeftArm", 416],
		["19_08.bvh", "LeftHand", 163],
		["80_14.bvh", "RightArm", 1464],
	]
	for case in cases:
		var file: String = case[0]
		var jname: String = case[1]
		var centre: int = case[2]
		var clip = BVHLoaderClass.load_from_file(DIRECTORY + file)
		if clip == null:
			continue
		var ji := int(clip.joint_map.get(jname, -1))
		if ji < 0:
			print(file, ": no ", jname)
			continue
		var j = clip.joints[ji]
		var dt: float = float(clip.frame_time)
		print("\n=== %s  %s  start_col=%d channels=%s  centre f%d ===" % [
			file, jname, j.channel_start_index, str(j.channels), centre])
		var prev: Quaternion = Quaternion.IDENTITY
		var have := false
		for i in range(maxi(0, centre - 5), mini(clip.motion_data.size(), centre + 6)):
			var row: PackedFloat32Array = clip.motion_data[i]
			var raw := PackedStringArray()
			for c in range(j.channels.size()):
				raw.append("%.2f" % row[j.channel_start_index + c])
			var lt: Transform3D = clip.sample_joint_local_transform(ji, dt * float(i))
			var q := lt.basis.get_rotation_quaternion().normalized()
			var d := 0.0
			if have:
				d = _deg(prev.inverse() * q)
			prev = q
			have = true
			print("  f%-5d raw[%s]  quat_delta=%6.2f" % [i, ", ".join(raw), d])
	quit(0)

func _deg(q: Quaternion) -> float:
	var qq := q
	if qq.w < 0.0:
		qq = Quaternion(-qq.x, -qq.y, -qq.z, -qq.w)
	return rad_to_deg(2.0 * acos(clampf(qq.w, -1.0, 1.0)))