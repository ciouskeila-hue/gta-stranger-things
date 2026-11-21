extends SceneTree
## Prints the bone path of the first rotation track of a few animations, to see
## which skeleton vocabulary a library was authored against.

const LIBS := ["res://tmp_animlib/ShooterLib.res", "res://tmp_animlib/MeleeLib.res"]


func _initialize() -> void:
	for path in LIBS:
		var lib = load(path) as AnimationLibrary
		if lib == null:
			print("FAIL %s" % path)
			continue
		var names := lib.get_animation_list()
		print("== %s" % path)
		var shown := 0
		for n in names:
			var a := lib.get_animation(n)
			for t in a.get_track_count():
				if a.track_get_type(t) != Animation.TYPE_ROTATION_3D:
					continue
				print("  %-28s %s" % [n, a.track_get_path(t)])
				break
			shown += 1
			if shown >= 3:
				break
		# Print the full unique bone set from one animation, sorted, so the caller
		# can diff it against the project's own rig bone names.
		var deep := lib.get_animation("idle" if lib.has_animation("idle") else String(names[0]))
		var bones := {}
		for t in deep.get_track_count():
			var np := deep.track_get_path(t)
			var key := String(np.get_concatenated_names())
			var sub := String(np.get_concatenated_subnames())
			bones["%s|%s" % [key, sub]] = true
		var list := bones.keys()
		list.sort()
		print("  bones(%d): %s" % [list.size(), ", ".join(PackedStringArray(list))])
	quit()