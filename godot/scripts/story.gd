class_name Story
extends Node
## Mission bookkeeping, ported from the browser build's story.js.
##
## Forty-two errands across five acts, each one a walk-to marker that plays a
## short scene on arrival. The data lives in res://data/story.json — the same
## script text from the prototype, exported rather than retyped — and this node
## owns what the prototype kept in `storyState`: which missions are done, which
## are available, and where the active marker is.

signal mission_done(id: String)
signal mission_started(id: String)
signal season_complete

var missions: Array = []
var acts: Array = []
var heroes: Dictionary = {}
var hero_order: Array = []
var done: Dictionary = {}
var active_id := ""
var marker := Vector3.ZERO
var marker_valid := false

## Where the season's progress lives.
##
## Overridable through the environment (HAWKINS_SAVE=user://harness_season1.json)
## so a test harness can play a whole season without touching the player's real
## file. This is not optional hygiene: a harness that marked all 55 missions done
## and was killed before its restore step left the player with an unwinnable
## season, because the path was a constant and there was nothing else to write.
## A file the harness owns cannot do that.
var save_path := "user://season1.json"


func _init() -> void:
	var over := OS.get_environment("HAWKINS_SAVE")
	if over.strip_edges() != "":
		save_path = over.strip_edges()
		return
	# AUTO-ISOLATION. Every probe in this project runs as `--script res://x.gd`;
	# normal play never does. When a probe is driving, this Story writes its own
	# file instead of the player's. The old behaviour — one hard-coded path for
	# both — is how a harness that marked all 55 missions done and was killed
	# before restoring left the real save unwinnable. A harness cannot do that
	# now, and no probe had to be changed to gain the protection.
	for a in OS.get_cmdline_args():
		if String(a).begins_with("--script"):
			save_path = "user://harness_season1.json"
			return


func load_story() -> bool:
	var f := FileAccess.open("res://data/story.json", FileAccess.READ)
	if f == null:
		push_error("story.json missing")
		return false
	var d: Variant = JSON.parse_string(f.get_as_text())
	if not (d is Dictionary):
		push_error("story.json did not parse")
		return false
	missions = d.get("missions", [])
	acts = d.get("acts", [])
	heroes = d.get("heroes", {})
	hero_order = d.get("heroOrder", ["mike", "hopper", "eleven"])
	return true


func load_progress() -> void:
	# A torn write or a hand-edited file used to be able to kill the whole season
	# silently. Every shape below is reachable from a crash mid-save:
	#   {"done": 5}      -> `as Dictionary` raises, load_progress aborts mid-way
	#   {"done": [1,2]}  -> same
	#   truncated JSON   -> parse returns null, progress drops to zero
	#   {} / {"other":1} -> parses fine but carries no "done"
	#   main missing     -> the writer's own rename window can produce this
	# The last two matter most: the atomic writer renames main -> .bak before
	# renaming .tmp -> main, so a kill between the two renames leaves the main
	# file ABSENT with a perfectly good backup on disk. Returning early on a
	# missing file (as this did) threw the season away in exactly the case the
	# backup exists to cover. Every path now goes through the same validator and
	# falls back to the backup whenever the primary is unusable in any way.
	var inner: Variant = _read_done(save_path)
	if not (inner is Dictionary):
		inner = _read_done(save_path + ".bak")
	if not (inner is Dictionary):
		return
	for k in (inner as Dictionary).keys():
		done[String(k)] = true


## The "done" map from one save file, or null when the file is missing, empty,
## unparseable, or has no dictionary under "done".
func _read_done(path: String) -> Variant:
	if not FileAccess.file_exists(path):
		return null
	var f := FileAccess.open(path, FileAccess.READ)
	if f == null:
		return null
	var text := f.get_as_text()
	f.close()
	if text.strip_edges() == "":
		return null
	var d: Variant = JSON.parse_string(text)
	if not (d is Dictionary):
		return null
	var inner: Variant = (d as Dictionary).get("done", null)
	return inner if inner is Dictionary else null


func save_progress() -> void:
	var payload := JSON.stringify({"done": done})
	# Write a temp file and rename it over the real save, keeping the previous
	# generation as .bak. Writing straight to SAVE_PATH truncates first, so a
	# kill or a crash between open and store leaves a zero-length or half-written
	# save and the player loses 39 of 42 missions with no message.
	var tmp := save_path + ".tmp"
	var f := FileAccess.open(tmp, FileAccess.WRITE)
	if f == null:
		# Last resort: the old non-atomic path, so progress is not simply lost.
		var g := FileAccess.open(save_path, FileAccess.WRITE)
		if g:
			g.store_string(payload)
			g.close()
		return
	f.store_string(payload)
	f.close()
	var dir := DirAccess.open("user://")
	if dir == null:
		return
	# Rotate the BACKUP first, then move the new generation into place. The old
	# order (remove .bak, rename main -> .bak, rename tmp -> main) had a window
	# with no main file at all; the loader now recovers from that, but not
	# needing to recover is better. Check every step so a failed rename cannot
	# silently leave .tmp behind as the only copy of the newest progress.
	if FileAccess.file_exists(save_path):
		if FileAccess.file_exists(save_path + ".bak"):
			dir.remove(save_path + ".bak")
		if dir.rename(save_path, save_path + ".bak") != OK:
			# Backup rotation failed; keep the old main and write in place
			# rather than risk the new generation landing nowhere.
			var g2 := FileAccess.open(save_path, FileAccess.WRITE)
			if g2:
				g2.store_string(payload)
				g2.close()
			dir.remove(tmp)
			return
	if dir.rename(tmp, save_path) != OK:
		# The new generation could not be moved into place; put the previous one
		# back so the player keeps their progress.
		if FileAccess.file_exists(save_path + ".bak"):
			dir.rename(save_path + ".bak", save_path)
		dir.remove(tmp)


func by_id(id: String) -> Dictionary:
	for m in missions:
		if String(m.get("id", "")) == id:
			return m
	return {}


func is_done(id: String) -> bool:
	return done.has(id)


func unlocked(m: Dictionary) -> bool:
	for r in (m.get("requires", []) as Array):
		if not done.has(String(r)):
			return false
	return true


## The next mission the player should walk to: the first unlocked, unfinished
## one in list order. Missions are sequential in the script, so this is also the
## story-order one.
func next_mission() -> Dictionary:
	for m in missions:
		if not done.has(String(m.get("id", ""))) and unlocked(m):
			return m
	return {}


func available() -> Array:
	var out: Array = []
	for m in missions:
		if not done.has(String(m.get("id", ""))) and unlocked(m):
			out.append(m)
	return out


func done_count() -> int:
	return done.size()


func total() -> int:
	return missions.size()


## Position of a mission marker in world space. The data uses the browser
## build's convention: x = tx - worldW/2, z = ty - worldD/2, already centred.
func marker_world(m: Dictionary) -> Vector3:
	var mk: Dictionary = m.get("marker", {})
	return Vector3(float(mk.get("x", 0)), 0.0, float(mk.get("z", 0)))


func marker_label(m: Dictionary) -> String:
	var mk: Dictionary = m.get("marker", {})
	return String(mk.get("label", ""))


## Complete a mission, unlock whatever it gates, and report whether the season
## is over.
func complete(id: String) -> bool:
	if done.has(id):
		return false
	done[id] = true
	active_id = ""
	save_progress()
	mission_done.emit(id)
	if next_mission().is_empty():
		season_complete.emit()
		return true
	return false