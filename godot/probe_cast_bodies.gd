extends SceneTree
## Which body and which tint does each speaker in m01 actually get, and did the
## override land on every mesh instance?
##
##   & $g --path <proj> -s probe_cast_bodies.gd

var _main: Node3D


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	_main = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	get_root().add_child(_main)
	for i in 30:
		await process_frame
	_main.call("freeze_quality", 0.45, 2)
	if bool(_main.get("night")):
		_main.call("_toggle_night")
	var d = _main.director
	if String(_main.player.rig.rig_id) != "mike":
		_main.call("_swap_hero", "mike")
		for i in 30:
			await process_frame
	var story: Story = _main.get("story") as Story
	var m: Dictionary = story.by_id("m01")
	d.call("run_scene", m, _main.player.rig)
	await process_frame
	print("hero=%s" % String(_main.player.rig.rig_id))
	var bodies: Dictionary = d.call("_assign_bodies", d.call("_speakers"),
		String(_main.player.rig.rig_id))
	for w in d.cast:
		var r: Node3D = d.cast[w]
		var tint: Color = d.call("_body_tint", String(w))
		var n_mi := 0
		var n_ov := 0
		var stack: Array = [r]
		while not stack.is_empty():
			var n: Node = stack.pop_back()
			if n is MeshInstance3D:
				n_mi += 1
				if (n as MeshInstance3D).material_override != null:
					n_ov += 1
			for c in n.get_children():
				stack.append(c)
		print("  %-4s body=%-7s tint=(%.2f,%.2f,%.2f) scaleY=%.3f mi=%d override=%d" % [
			String(w), String(bodies.get(w, "?")), tint.r, tint.g, tint.b,
			r.scale.y, n_mi, n_ov])
	quit()