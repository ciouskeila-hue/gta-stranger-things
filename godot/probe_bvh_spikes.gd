extends SceneTree
## Counts single-frame discontinuities in the SOURCE channel data.
##
## Why this is measured in source space and not on the rig: the retarget
## multiplies every deviated rotation on the LEFT by a constant, and left
## multiplication preserves the angle between consecutive rotations exactly.
## So a measured per-frame jump on the rig equals the -- possibly amplified --
## jump of the underlying channel, and a spike here is a spike there.
##
## A spike is defined narrowly, so real fast motion cannot be mistaken for one:
## the middle sample must be far from BOTH neighbours while the neighbours are
## close to each other. A hand waving fast fails that test; a single bad frame
## in the capture passes it.

const BVHLoaderClass = preload("res://scripts/bvh_loader.gd")
const DIR := "res://downloads_test/bvh_batch/"
const SPIKE_MIN := 12.0 # degrees, middle vs both neighbours
const NEIGHBOUR_MAX := 6.0 # degrees, the neighbours vs each other

var _done := false

func _process(_d: float) -> bool:
	if _done:
		return true
	_done = true
	_run()
	return true

func _run() -> void:
	var files := _list_dir(DIR)
	for f in files:
		var clip = BVHLoaderClass.load_from_file(DIR + f)
		if clip == null:
			continue
		var dt: float = float(clip.frame_time)
		var per_joint := {}
		var total := 0
		for j in range(clip.joints.size()):
			var jn: String = clip.joints[j].name
			if jn.to_lower().ends_with("_end"):
				continue
			var hits := 0
			var worst := 0.0
			for i in range(1, clip.motion_data.size() - 1):
				var a: Transform3D = clip.sample_joint_local_transform(j, dt * float(i - 1))
				var b: Transform3D = clip.sample_joint_local_transform(j, dt * float(i))
				var c: Transform3D = clip.sample_joint_local_transform(j, dt * float(i + 1))
				var qa := a.basis.get_rotation_quaternion().normalized()
				var qb := b.basis.get_rotation_quaternion().normalized()
				var qc := c.basis.get_rotation_quaternion().normalized()
				var ab := _deg(qa.inverse() * qb)
				var bc := _deg(qb.inverse() * qc)
				var ac := _deg(qa.inverse() * qc)
				if ab > SPIKE_MIN and bc > SPIKE_MIN and ac < NEIGHBOUR_MAX:
					hits += 1
					worst = maxf(worst, minf(ab, bc))
			if hits > 0:
				per_joint[jn] = [hits, worst]
				total += hits
		var names := per_joint.keys()
		names.sort_custom(func(x, y): return int(per_joint[x][0]) > int(per_joint[y][0]))
		var bits := PackedStringArray()
		for k in names.slice(0, 4):
			bits.append("%s x%d (%.1f deg)" % [k, int(per_joint[k][0]), float(per_joint[k][1])])
		print("%-10s frames=%-5d spikes=%-4d %s" % [
			f.get_basename(), clip.motion_data.size(), total, " | ".join(bits)])
	quit(0)

func _deg(q: Quaternion) -> float:
	var qq := q
	if qq.w < 0.0:
		qq = Quaternion(-qq.x, -qq.y, -qq.z, -qq.w)
	return rad_to_deg(2.0 * acos(clampf(qq.w, -1.0, 1.0)))

func _list_dir(rel: String) -> PackedStringArray:
	var out := PackedStringArray()
	var d := DirAccess.open(ProjectSettings.globalize_path(rel))
	if d == null:
		return out
	d.list_dir_begin()
	var n := d.get_next()
	while n != "":
		if not d.current_is_dir() and n.to_lower().ends_with(".bvh"):
			out.append(n)
		n = d.get_next()
	d.list_dir_end()
	out.sort()
	return out