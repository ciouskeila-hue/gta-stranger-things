extends SceneTree
## Which missions actually have a two-speaker scene, and where does the harness's
## availability filter lose them?

func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	for i in 20:
		await process_frame
	var story: Story = main.get("story") as Story
	print("missions=%d  done=%d  available=%d" % [
		story.missions.size(), story.done.size(), story.available().size()])
	var two_all := 0
	var two_avail := 0
	for m in story.missions:
		var mm: Dictionary = m
		var sc: Array = mm.get("scene", [])
		var who := {}
		for l in sc:
			var w := String((l as Dictionary).get("who", ""))
			if w != "":
				who[w] = true
		if who.size() >= 2:
			two_all += 1
			var is_done := story.is_done(String(mm.get("id", "")))
			var is_unlocked := story.unlocked(mm)
			if not is_done and is_unlocked:
				two_avail += 1
			if two_all <= 8:
				print("  %s  who=%s  done=%s unlocked=%s" % [
					String(mm.get("id", "?")), str(who.keys()), str(is_done), str(is_unlocked)])
	print("two-speaker missions total=%d  available=%d" % [two_all, two_avail])
	# What does an unlocked outstanding mission look like?
	for m in story.available():
		var mm: Dictionary = m
		print("available %s  scene=%d  requires=%s" % [
			String(mm.get("id", "?")), (mm.get("scene", []) as Array).size(),
			str(mm.get("requires", []))])
		break
	return