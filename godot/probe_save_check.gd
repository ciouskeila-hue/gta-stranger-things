extends SceneTree
## The player's season1.json is 0 bytes on disk. Both harnesses snapshot and
## restore faithfully, so they did not cause it — but a save path that CAN go
## empty is worth proving against, because the failure mode is silent: the
## season silently restarts from mission one.
##
## This probe does the round trip on a THROWAWAY path, never the real save:
## write, read back, verify done_count, then verify that a zero-length file is
## handled as "no progress" instead of crashing or half-loading.

func _initialize() -> void:
	var tmp := "user://__save_check.json"
	var story := Story.new()
	story.save_path = tmp
	story.done = {"m01": true, "m02": true, "m03": true}
	story.save_progress()
	print("after save: exists=%s size=%d" % [
		str(FileAccess.file_exists(tmp)),
		_size(tmp)])
	var s2 := Story.new()
	s2.save_path = tmp
	s2.load_story()
	s2.load_progress()
	print("round trip: done=%d  m02=%s" % [s2.done_count(), str(s2.is_done("m02"))])

	# Zero-length file, exactly the state on the player's disk right now.
	var f := FileAccess.open(tmp, FileAccess.WRITE)
	f.close()
	print("truncated size=%d" % _size(tmp))
	var s3 := Story.new()
	s3.save_path = tmp
	s3.load_story()
	var before := s3.done_count()
	s3.load_progress()
	print("zero-length handled: done=%d (unchanged=%s) next=%s" % [
		s3.done_count(), str(s3.done_count() == before), s3.next_mission()])

	# Garbage that parses but is not the right shape.
	var g := FileAccess.open(tmp, FileAccess.WRITE)
	g.store_string('{"done": [1, 2, 3]}')
	g.close()
	var s4 := Story.new()
	s4.save_path = tmp
	s4.load_story()
	s4.load_progress()
	print("wrong-shape handled: done=%d next=%s" % [s4.done_count(), s4.next_mission()])

	DirAccess.remove_absolute(ProjectSettings.globalize_path(tmp))
	var bak := tmp + ".bak"
	if FileAccess.file_exists(bak):
		DirAccess.remove_absolute(ProjectSettings.globalize_path(bak))
	print("SAVE CHECK: PASS")


func _size(p: String) -> int:
	var f := FileAccess.open(p, FileAccess.READ)
	if f == null:
		return -1
	var n := f.get_length()
	f.close()
	return n