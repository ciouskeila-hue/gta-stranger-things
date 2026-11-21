extends SceneTree
## Verifies the installed libraries load through AnimLib and that every entry in
## its CLIPS table resolves to a clip that actually exists. A mapping entry that
## names a missing clip would otherwise fail silently at the moment a character
## asked for it, mid-scene.
##
##   & $g --path <proj> --headless -s probe_animlib_load.gd


func _initialize() -> void:
	var libs := {}
	for short in ["ual2", "uallib", "shooterl"]:
		var lib := AnimLib.load_library(short)
		if lib == null:
			print("FAIL load %s" % short)
			continue
		var n := lib.get_animation_list().size()
		libs[short] = n
		print("%-10s clips=%d" % [short, n])
	print("--- CLIPS table ---")
	var bad := 0
	for key in AnimLib.CLIPS.keys():
		var e: Array = AnimLib.CLIPS[key]
		var short := String(e[0])
		var want := String(e[1])
		var got := AnimLib.resolve_clip(String(key))
		if String(got[0]) == "":
			print("  UNRESOLVED  %-14s -> %s/%s" % [key, short, want])
			bad += 1
	print("entries=%d  unresolved=%d" % [AnimLib.CLIPS.size(), bad])
	quit()