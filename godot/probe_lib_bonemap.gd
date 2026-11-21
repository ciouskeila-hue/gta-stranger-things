extends SceneTree
## Measures how a Godot-native AnimationLibrary's own bone vocabulary scores
## against the project's Humanoid alias table, WITHOUT needing the model it was
## authored on.
##
## The libraries store tracks as `%GeneralSkeleton:Hips`. That node name is the
## standard's own spelling, so a Skeleton3D built with those bone names is an
## exact model of the library's skeleton. Feeding that to Humanoid.resolve answers
## the only question that matters: how many of the 56 standard slots does this
## library fill, and therefore how much of a character will it actually animate?
##
##   & $g --path <proj> --headless -s probe_lib_bonemap.gd

const LIBS := ["res://tmp_animlib/ShooterLib.res", "res://tmp_animlib/MeleeLib.res"]


func _initialize() -> void:
	for path in LIBS:
		var lib = load(path) as AnimationLibrary
		if lib == null:
			print("FAIL %s" % path)
			continue
		var names := lib.get_animation_list()
		# Collect the union of bone names across every clip: a library that names
		# the fingers in one anim and not another still has them.
		var bones := {}
		for n in names:
			var a := lib.get_animation(n)
			for t in a.get_track_count():
				var np := a.track_get_path(t)
				if np.get_name_count() == 0:
					continue
				# TYPE_ROTATION_3D tracks store the bone in the SUBNAMES, not in the
				# name list: the path is `%GeneralSkeleton:Hips` rendered as
				# names="%GeneralSkeleton" subnames="Hips". Reading get_name() here
				# returned only the node for every track and scored 1 bone / 0 slots.
				var bone := String(np.get_concatenated_subnames())
				bones[bone] = true
		var skel := Skeleton3D.new()
		# Bone order matters only for parenting; the alias table matches by name.
		for b in bones.keys():
			skel.add_bone(String(b))
		var slots := Humanoid.resolve(skel)
		var missing: Array = []
		for slot in Humanoid.ALIASES.keys():
			if not slots.has(slot):
				missing.append(String(slot))
		missing.sort()
		print("== %s  clips=%d  bones=%d  mapped=%d/56" % [
			path.get_file(), names.size(), bones.size(), slots.size()])
		print("   missing: %s" % ", ".join(PackedStringArray(missing)))
		skel.free()
	quit()