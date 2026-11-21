extends SceneTree
## Compares, bone by bone, the LIBRARY's rest local rotation against the rig's own
## rest local rotation for every mapped slot.
##
## This decides how the mocap layer should compose at all. If the two rests agree,
## the clip's local rotation transfers with no correction and the rig keeps its
## own joint positions. If they disagree, the disagreement has to be applied on
## the correct side — which is the bug being chased, so the number has to come
## before the formula.
##
##   & $g --path <proj> --headless -s probe_rest_diff.gd      $env:ACTION

func _initialize() -> void:
	var action := OS.get_environment("ACTION")
	if action == "":
		action = "jog"
	var rig := Rig.new()
	get_root().add_child(rig)
	if not rig.build("hopper", null):
		print("FAIL build")
		quit()
		return
	var got := AnimLib.resolve_clip(action)
	print("action=%s lib=%s clip=%s" % [action, got[0], got[1]])
	if String(got[0]) == "":
		quit()
		return
	var lib := AnimLib.load_library(String(got[0]))
	var clip: Animation = lib.get_animation(String(got[1]))
	var src := AnimLib.source_rest(String(got[0]))
	var slots: Dictionary = Humanoid.resolve(rig.skel)
	var skel: Skeleton3D = rig.skel

	var rows: Array = []
	for t in clip.get_track_count():
		if clip.track_get_type(t) != Animation.TYPE_ROTATION_3D:
			continue
		var key := String(clip.track_get_path(t).get_concatenated_subnames())
		var slot := AnimLib.slot_of(key)
		if slot == "" or not slots.has(slot):
			continue
		var d := skel.find_bone(String(slots[slot]))
		if d < 0 or not src.has(key):
			continue
		var mine: Quaternion = skel.get_bone_rest(d).basis.get_rotation_quaternion()
		var theirs: Quaternion = src[key]
		rows.append([AnimLib.short_deg(mine.inverse() * theirs), key, String(slots[slot])])
	rows.sort_custom(func(a, b): return float(a[0]) > float(b[0]))
	print("mapped bones=%d   worst rest differences (library rest vs rig rest):" % rows.size())
	for i in mini(14, rows.size()):
		print("   %-20s %-22s %6.1f deg" % [String(rows[i][1]), String(rows[i][2]), float(rows[i][0])])
	var sum := 0.0
	for r in rows:
		sum += float(r[0])
	print("mean difference = %.2f deg over %d bones" % [sum / maxf(rows.size(), 1.0), rows.size()])
	quit()