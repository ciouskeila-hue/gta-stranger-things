extends SceneTree

const BVHLoaderClass = preload("res://scripts/bvh_loader.gd")

func _initialize() -> void:
	var path := "res://assets/anim/bvh/test_baseline.bvh"
	var f := FileAccess.open(path, FileAccess.READ)
	var text := f.get_as_text()
	f.close()
	var lines := text.split("\n")
	var in_motion := false
	var ch_sum := 0
	for i in lines.size():
		var l := lines[i].strip_edges()
		if l == "MOTION":
			in_motion = true
			continue
		if in_motion:
			continue
		if l.begins_with("CHANNELS"):
			var p := l.split(" ", false)
			ch_sum += p[1].to_int()
	print("CHANNELS sum = ", ch_sum)
	var rows := []
	in_motion = false
	for i in lines.size():
		var l := lines[i].strip_edges()
		if l == "MOTION":
			in_motion = true
			continue
		if not in_motion or l.is_empty():
			continue
		var p := l.split(" ", false)
		rows.append([p[0], p.size(), p[0].to_upper().begins_with("FRAMES")])
	for r in rows:
		print(r)
	var clip = BVHLoaderClass.parse(text)
	print("parsed: joints=", clip.joints.size(), " total_channels=", clip.total_channels,
		" frames=", clip.frame_count, " motion_rows=", clip.motion_data.size())
	quit(0)