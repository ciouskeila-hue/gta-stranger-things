extends SceneTree
## Lists every animation inside a Godot AnimationLibrary resource.
##
##   & $g --path <proj> --headless -s probe_list_animlib.gd
##
## The libraries here were authored against Godot 4.x; `.res` is a binary
## Resource, so `load()` is the only way in. Printed as JSON-ish lines so the
## caller can count and diff without parsing a tree dump.

const LIBS := ["res://tmp_animlib/ShooterLib.res", "res://tmp_animlib/MeleeLib.res"]


func _initialize() -> void:
	for path in LIBS:
		var lib = load(path)
		if lib == null:
			print("FAIL load %s" % path)
			continue
		if not (lib is AnimationLibrary):
			print("FAIL type %s -> %s" % [path, lib.get_class()])
			continue
		var names: PackedStringArray = (lib as AnimationLibrary).get_animation_list()
		print("== %s  count=%d" % [path, names.size()])
		for n in names:
			var a: Animation = (lib as AnimationLibrary).get_animation(n)
			print("  %-34s len=%.2f tracks=%d loop=%s" % [
				n, a.length, a.get_track_count(),
				str(a.loop_mode != Animation.LOOP_NONE)])
	quit()