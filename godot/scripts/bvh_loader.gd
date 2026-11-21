class_name BVHLoader
extends RefCounted
## Native GDScript BVH (Biovision Hierarchy) Motion Capture Parser.
## Reads .bvh files and produces a structured motion clip with joint hierarchy,
## channel transforms, frame timing, and per-frame transforms.

class BVHJoint:
	var name: String = ""
	var parent_index: int = -1
	var offset: Vector3 = Vector3.ZERO
	var channels: Array[String] = [] # e.g. ["Xposition", "Yposition", "Zposition", "Zrotation", "Xrotation", "Yrotation"]
	var channel_start_index: int = 0
	var children: Array[int] = []

class BVHClip:
	var joints: Array[BVHJoint] = []
	var joint_map: Dictionary = {} # name -> joint index
	var frame_count: int = 0
	var frame_time: float = 0.0333333
	var total_channels: int = 0
	var motion_data: Array[PackedFloat32Array] = [] # per-frame channel floats
	## Frames whose isolated orientation glitches `repair_spikes` has replaced.
	## Kept on the clip so a probe can report it rather than silently trusting.
	var spikes_repaired: int = 0

	func get_duration() -> float:
		return frame_count * frame_time

	## Evaluates local transform of joint at fractional time t
	func sample_joint_local_transform(joint_idx: int, t: float) -> Transform3D:
		if frame_count == 0 or joint_idx < 0 or joint_idx >= joints.size():
			return Transform3D.IDENTITY
		if motion_data.is_empty():
			return Transform3D(Basis.IDENTITY, joints[joint_idx].offset * 0.01)
		var j := joints[joint_idx]
		var frame_float = t / frame_time
		var f0 = clampi(int(frame_float), 0, frame_count - 1)
		var f1 = clampi(f0 + 1, 0, frame_count - 1)
		var frac = clampf(frame_float - float(f0), 0.0, 1.0)

		var d0: PackedFloat32Array = motion_data[f0]
		var d1: PackedFloat32Array = motion_data[f1]

		# OFFSET is in the file's own units (centimetres, by convention). The rest
		# globals in BVHRetarget scale it by 0.01, so the sampled local must use the
		# same scale or the source skeleton is built 100x too large and every
		# deviation is computed from nonsense.
		var pos := j.offset * 0.01
		var rot_basis := Basis.IDENTITY

		var c_idx = j.channel_start_index
		for ch in j.channels:
			var v0 = d0[c_idx]
			var v1 = d1[c_idx]
			var val = lerpf(v0, v1, frac)
			match ch:
				"Xposition": pos.x = val * 0.01 # centimetres -> metres
				"Yposition": pos.y = val * 0.01
				"Zposition": pos.z = val * 0.01
				"Xrotation":
					var rad = deg_to_rad(val)
					rot_basis = rot_basis * Basis(Vector3.RIGHT, rad)
				"Yrotation":
					var rad = deg_to_rad(val)
					rot_basis = rot_basis * Basis(Vector3.UP, rad)
				"Zrotation":
					var rad = deg_to_rad(val)
					rot_basis = rot_basis * Basis(Vector3.BACK, rad)
			c_idx += 1

		return Transform3D(rot_basis, pos)

static func load_from_file(path: String) -> BVHClip:
	var f := FileAccess.open(path, FileAccess.READ)
	if f == null:
		push_error("Cannot open BVH file: " + path)
		return null
	var content = f.get_as_text()
	f.close()
	return parse(content)

static func parse(text: String) -> BVHClip:
	var clip := BVHClip.new()
	var lines := text.split("\n")
	var line_idx := 0
	var joint_stack: Array[int] = []
	var total_ch_counter := 0

	# 1. Parse Hierarchy
	while line_idx < lines.size():
		var raw_line = lines[line_idx].strip_edges()
		line_idx += 1
		if raw_line.is_empty():
			continue
		if raw_line == "MOTION":
			break

		var parts = raw_line.split(" ", false)
		if parts.is_empty():
			continue

		var token = parts[0].to_upper()
		if token == "ROOT" or token == "JOINT":
			var j := BVHJoint.new()
			j.name = parts[1] if parts.size() > 1 else ("Joint_%d" % clip.joints.size())
			j.parent_index = joint_stack.back() if not joint_stack.is_empty() else -1
			var my_idx = clip.joints.size()
			if j.parent_index >= 0:
				clip.joints[j.parent_index].children.append(my_idx)
			clip.joints.append(j)
			clip.joint_map[j.name] = my_idx
			joint_stack.append(my_idx)
		elif token == "End" or (token == "END" and parts.size() > 1 and parts[1].to_upper() == "SITE"):
			var j := BVHJoint.new()
			j.name = (clip.joints[joint_stack.back()].name + "_End") if not joint_stack.is_empty() else "EndSite"
			j.parent_index = joint_stack.back() if not joint_stack.is_empty() else -1
			var my_idx = clip.joints.size()
			if j.parent_index >= 0:
				clip.joints[j.parent_index].children.append(my_idx)
			clip.joints.append(j)
			joint_stack.append(my_idx)
		elif token == "OFFSET":
			if not joint_stack.is_empty():
				var curr = clip.joints[joint_stack.back()]
				if parts.size() >= 4:
					curr.offset = Vector3(parts[1].to_float(), parts[2].to_float(), parts[3].to_float())
		elif token == "CHANNELS":
			if not joint_stack.is_empty():
				var curr = clip.joints[joint_stack.back()]
				var num = parts[1].to_int()
				curr.channel_start_index = total_ch_counter
				for c in range(2, parts.size()):
					curr.channels.append(parts[c])
				total_ch_counter += num
		elif token == "}":
			if not joint_stack.is_empty():
				joint_stack.pop_back()

	clip.total_channels = total_ch_counter

	# 2. Parse Motion
	while line_idx < lines.size():
		var raw_line = lines[line_idx].strip_edges()
		line_idx += 1
		if raw_line.is_empty():
			continue
		var parts = raw_line.split(" ", false)
		if parts.is_empty():
			continue
		if parts[0].to_upper().begins_with("FRAMES:"):
			if parts.size() > 1:
				clip.frame_count = parts[1].to_int()
			elif parts[0].contains(":"):
				var sub = parts[0].split(":")
				if sub.size() > 1:
					clip.frame_count = sub[1].to_int()
		elif parts[0].to_upper() == "FRAME" and parts.size() > 1 and parts[1].to_upper().begins_with("TIME:"):
			if parts.size() > 2:
				clip.frame_time = parts[2].to_float()
			elif parts[1].contains(":"):
				var sub = parts[1].split(":")
				if sub.size() > 1:
					clip.frame_time = sub[1].to_float()
		else:
			# Motion data frame. Real files in the wild are often short: a
			# publisher's exporter drops the trailing all-zero channels, so a
			# 63-channel header can arrive with 57 numbers per row. Rejecting
			# such a row (the previous behaviour) emptied `motion_data` and the
			# first sample crashed on index 0 of an empty array. Pad instead —
			# a missing trailing channel is genuinely absent motion, and 0 is
			# what absent means in a BVH.
			if parts[0].to_upper().begins_with("FRAME") or not _all_numeric(parts):
				continue
			var row := PackedFloat32Array()
			row.resize(clip.total_channels)
			var cur_col := 0
			for p in parts:
				if cur_col < clip.total_channels:
					row[cur_col] = p.to_float()
					cur_col += 1
			if cur_col > 0:
				clip.motion_data.append(row)

	if clip.frame_count == 0:
		clip.frame_count = clip.motion_data.size()

	return clip


static func _all_numeric(parts: PackedStringArray) -> bool:
	for p in parts:
		var s := p.strip_edges()
		if s.is_empty():
			continue
		if not (s.is_valid_float() or s.is_valid_int()):
			return false
	return true


## Removes orientation glitches from the motion data, in place.
##
## WHY THIS IS NEEDED AT ALL
## CMU's captures are 120 fps marker reconstructions. Occlusion, or a marker
## attributed to the wrong joint, corrupts a joint for a few frames: it whips
## away and snaps back. Measured on the files in hand, `19_08.bvh` steps
## LeftHand by 38.4 degrees in one 8.3 ms frame, and `80_48.bvh` walks LeftArm
## through 15/37/57/8/18/16 degrees per frame after a run of 6-7.
##
## WHY THE OBVIOUS TESTS DO NOT WORK
## Three were measured and all three are wrong:
##
##   "middle frame far from BOTH neighbours"  misses 2-6 frame corruption
##                                            spans, and fires on real whips.
##   "neighbours agree"                       rejects anything with a
##                                            two-frame span, because the two
##                                            neighbours of such a span sit on
##                                            opposite sides of the excursion.
##   "angular step above N degrees"           rejects real fast motion. Measured
##                                            on `138_14.bvh` LeftArm: 8.0, 10.7,
##                                            14.4, 18.2, 19.4, 23.4, 10.1, 4.0,
##                                            2.6 degrees per frame — a smooth
##                                            acceleration, i.e. a real gesture,
##                                            that peaks at the same magnitude a
##                                            glitch does.
##
## WHAT DISTINGUISHES THEM IS JERK, NOT SPEED.
## Real motion accelerates smoothly: a fast frame is surrounded by other fast
## frames. Corruption does not: it spikes and collapses. So each frame's angular
## step is compared against the MEDIAN step of its neighbourhood, and a frame is
## repaired only when it exceeds that median by `ratio` while also exceeding an
## absolute `floor_deg`. Measured ratios on the two cases above:
##
##   138_14/LeftArm  peak 23.4 vs local median 14.4  -> 1.6x  kept  (real)
##   80_48/LeftArm   peak 57.4 vs local median  5.5  -> 10.5x repaired (glitch)
##   19_08/LeftHand  38.4     vs local median  1.5  -> 26x  repaired (glitch)
##
## Contiguous runs of flagged frames are interpolated across as a unit (from the
## last good frame before to the first good frame after), because a span of
## three bad frames cannot be fixed one frame at a time: the middle of a run
## would be interpolated from two frames that are themselves still corrupt.
##
## Returns the number of frames written, which callers should report rather than
## silently trust.
static func repair_outliers(clip: BVHClip, from_frame := 0, ratio := 3.0,
		floor_deg := 8.0, window := 5) -> int:
	if clip == null or clip.motion_data.size() < 5:
		return 0
	var n := clip.motion_data.size()
	var repaired := 0

	for j in clip.joints:
		# Rotation channels only. Both the absolute column index and the declared
		# channel name are carried, because the axis must come from the NAME and
		# the column tells us where to read. Building them together also means a
		# file whose channels are not in the usual order still composes correctly.
		var cols: Array[int] = []
		var names: Array[String] = []
		for c in range(j.channels.size()):
			var ch := String(j.channels[c])
			if ch.ends_with("rotation"):
				cols.append(j.channel_start_index + c)
				names.append(ch)
		if cols.size() < 2:
			continue

		# 1. Angular step between consecutive frames, for every frame.
		var quats: Array[Quaternion] = []
		quats.resize(n)
		for i in n:
			quats[i] = _row_quat(clip.motion_data[i], cols, names)
		var steps := PackedFloat32Array()
		steps.resize(n)
		steps[0] = 0.0
		for i in range(1, n):
			steps[i] = _quat_deg(quats[i - 1].inverse() * quats[i])

		# 2. Flag frames whose step is an outlier against their own neighbourhood.
		#
		#    `from_frame` is the first PERFORMANCE frame; anything before it is
		#    a synthetic reference pose that is not motion at all. The step that
		#    LEAVES that reference (from_frame-1 -> from_frame) is therefore
		#    meaningless: measured at 80-150 degrees on every clip, because it
		#    really is a T-pose snapping into the first real pose. Flagging it
		#    would interpolate the genuine opening frame away and report the
		#    result as a jump — which is exactly what happened when this probe
		#    first ran with the flagging starting one frame too early.
		#
		#    So flagging starts at from_frame + 1, and the neighbourhood window
		#    never reaches back past from_frame + 1 either, or that same
		#    meaningless step would poison the median.
		var flag_lo := from_frame + 1
		var flagged := PackedByteArray()
		flagged.resize(n)
		var any := false
		if flag_lo < n:
			for i in range(flag_lo, n):
				if steps[i] < floor_deg:
					continue
				var local: Array[float] = []
				for k in range(maxi(flag_lo, i - window), mini(n, i + window + 1)):
					if k != i:
						local.append(steps[k])
				if local.is_empty():
					continue
				local.sort()
				var med: float = local[local.size() / 2]
				# A zero median means the joint was at rest around this frame; any
				# step at all is then an outlier, which is exactly right.
				if steps[i] > maxf(med * ratio, floor_deg):
					flagged[i] = 1
					any = true
		if not any:
			continue

		# 3. Interpolate each contiguous run from the good frame before it to the
		#    good frame after it. Nothing is invented: the endpoints are the
		#    file's own values, and the file interpolates linearly between frames
		#    anyway, so this is what the capture would have read if the markers
		#    had not dropped out.
		var i := maxi(flag_lo, 1)
		while i < n:
			if flagged[i] == 0:
				i += 1
				continue
			var start := i
			var end := i
			while end + 1 < n and flagged[end + 1] == 1:
				end += 1
			var before := start - 1
			var after := mini(end + 1, n - 1)
			var span := float(after - before)
			for f in range(start, end + 1):
				var w := float(f - before) / span
				for col in cols:
					clip.motion_data[f][col] = lerpf(
						clip.motion_data[before][col], clip.motion_data[after][col], w)
				repaired += 1
			i = end + 1
	return repaired


## Composes one frame's rotation channels exactly as
## `sample_joint_local_transform` does: multiply in the order the file declares
## them, each about the axis its NAME gives. `cols` and `names` are parallel.
static func _row_quat(row: PackedFloat32Array, cols: Array[int], names: Array[String]) -> Quaternion:
	var m := Basis.IDENTITY
	for k in range(cols.size()):
		var rad := deg_to_rad(row[cols[k]])
		match names[k]:
			"Xrotation":
				m = m * Basis(Vector3.RIGHT, rad)
			"Yrotation":
				m = m * Basis(Vector3.UP, rad)
			"Zrotation":
				m = m * Basis(Vector3.BACK, rad)
	return m.get_rotation_quaternion().normalized()


## Angle in degrees between two quaternions, taking the short way round.
static func _quat_deg(q: Quaternion) -> float:
	var qq := q
	if qq.w < 0.0:
		qq = Quaternion(-qq.x, -qq.y, -qq.z, -qq.w)
	return rad_to_deg(2.0 * acos(clampf(qq.w, -1.0, 1.0)))
