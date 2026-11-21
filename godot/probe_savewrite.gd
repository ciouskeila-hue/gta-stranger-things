extends SceneTree
## Prove the isolation end to end: mark a pile of missions done, write progress,
## and confirm the bytes landed in the harness file. Run the same thing before
## the fix and it would have written the player's season1.json.

func _initialize() -> void:
	var s := Story.new()
	s.load_story()
	s.load_progress()
	var before := s.done_count()
	for m in s.missions:
		s.done[String(m.get("id", ""))] = true
	s.save_progress()
	var real := ProjectSettings.globalize_path("user://season1.json")
	var mine := ProjectSettings.globalize_path(s.save_path)
	print("save_path=%s" % s.save_path)
	print("before=%d wrote=%d" % [before, s.done_count()])
	print("harness_file=%s (exists=%s)" % [mine, FileAccess.file_exists(mine)])
	print("real_file=%s (exists=%s)" % [real, FileAccess.file_exists(real)])
	# Clean our own file up so the next probe starts from a known state.
	for k in ["", ".bak", ".tmp"]:
		if FileAccess.file_exists(mine + k):
			DirAccess.remove_absolute(mine + k)
	s.free()
	quit()
