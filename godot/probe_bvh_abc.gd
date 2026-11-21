extends SceneTree
## For each (clip, joint, frame) where the middle frame leaps away from BOTH
## neighbours, print all three deltas: |a-b|, |b-c| and |a-c|.
##
## The spike repair currently also requires |a-c| <= 6 deg ("the neighbours
## agree"). This probe exists to find out whether the frames it MISSED are
## missed because the neighbours themselves disagree by more than that — i.e.
## whether the acceptance window is too tight — or because the artifact is not
## an isolated middle frame at all (a step that never returns), which a window
## of any width cannot fix by interpolation.

const BVHLoaderClass = preload("res://scripts/bvh_loader.gd")
const DIRECTORY := "res://downloads_test/bvh_batch/"
const CLIPS := ["18_10.bvh", "19_08.bvh", "80_14.bvh", "80_48.bvh", "138_14.bvh", "19_11.bvh"]

var _done := false

func _process(_d: float) -> bool:
	if _done:
		return true
	_done = true
	_run()
	return true

func _run() -> void:
	for file in CLIPS:
		var clip = BVHLoaderClass.load_from_file(DIRECTORY + file)
		if clip == null:
			continue
		# Re-load a pristine copy: create_plan repairs in place, and this probe
		# must see the file as shipped.
		var raw = BVHLoaderClass.load_from_file(DIRECTORY + file)
		var dt: float = float(raw.frame_time)
		var found: Array = []
		for j in range(raw.joints.size()):
			var jname: String = raw.joints[j].name
			if jname.to_lower().ends_with("_end"):
				continue
			for i in range(1, raw.motion_data.size() - 1):
				var qa := raw.sample_joint_local_transform(j, dt * float(i - 1)).basis.get_rotation_quaternion().normalized()
				var qb := raw.sample_joint_local_transform(j, dt * float(i)).basis.get_rotation_quaternion().normalized()
				var qc := raw.sample_joint_local_transform(j, dt * float(i + 1)).basis.get_rotation_quaternion().normalized()
				var ab := _deg(qa.inverse() * qb)
				var bc := _deg(qb.inverse() * qc)
				if ab > 12.0 and bc > 12.0:
					found.append([_deg(qa.inverse() * qc), ab, bc, jname, i])
		found.sort_custom(func(x, y): return float(x[1]) > float(y[1]))
		print("\n=== %s : %d isolated-leap frames ===" % [file, found.size()])
		# Would it return? Check the delta AFTER the leap back to normal.
		for f in found.slice(0, 8):
			var ac: float = f[0]
			var ab: float = f[1]
			var bc: float = f[2]
			var jname: String = f[3]
			var i: int = f[4]
			var verdict := "REPAIRABLE (neighbours agree)" if ac <= 6.0 else (
				"REPAIRABLE if window widened to %.0f" % ac if ac <= 30.0 else "STEP (neighbours disagree)")
			print("  f%-5d %-16s a-b=%6.2f b-c=%6.2f a-c=%6.2f   %s" % [i, jname, ab, bc, ac, verdict])
	quit(0)

func _deg(q: Quaternion) -> float:
	var qq := q
	if qq.w < 0.0:
		qq = Quaternion(-qq.x, -qq.y, -qq.z, -qq.w)
	return rad_to_deg(2.0 * acos(clampf(qq.w, -1.0, 1.0)))