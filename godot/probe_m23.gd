extends SceneTree
## What order does the story actually hand out missions, and is m23 reachable?
##
## The first version of this probe called `story.data()`, which Story does not
## have, so it never ran. The real surface is `missions` + `next_mission()` +
## `unlocked()`. Simulating the chain here is cheap and settles whether the
## playtest failure is a story-graph problem or a runtime one.

func _initialize() -> void:
	var story := Story.new()
	story.load_story()
	print("total missions=%d" % story.total())
	var order: Array = []
	for i in 60:
		var m: Dictionary = story.next_mission()
		if m.is_empty():
			break
		var id := String(m.get("id", ""))
		order.append(id)
		var season: bool = story.complete(id)
		if season:
			print("season_complete emitted at %s (index %d)" % [id, i])
			break
	print("walked %d, done=%d" % [order.size(), story.done_count()])
	print("order: %s" % str(order))
	for want in ["m22", "m23", "m24", "m25"]:
		print("%s in order at index %d  done=%s" % [
			want, order.find(want), str(story.done.has(want))])
		var m2: Dictionary = story.by_id(want)
		print("   exists=%s hero=%s requires=%s" % [
			str(not m2.is_empty()), String(m2.get("hero", "")),
			str(m2.get("requires", []))])
	# Ids in the data that no dependency ever points at and that no chain reaches
	# would explain a mission the walk never visits, but the playtest walked 42/42.
	var by_id_seen := {}
	for id in order:
		by_id_seen[id] = true
	var missing: Array = []
	for m in story.missions:
		var mid := String(m.get("id", ""))
		if not by_id_seen.has(mid):
			missing.append(mid)
	print("missions the chain never reaches: %s" % str(missing))
	quit()