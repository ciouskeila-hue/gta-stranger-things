extends SceneTree
## Measures the actual staging of the conversation: where the two bodies stand,
## how far apart, and which way each is facing. "Two people talking" or "two
## people standing near each other" is a number, and it is the difference the user
## can see instantly.
##
##   & $g --path <proj> --headless -s probe_cutscene_geo.gd

func _initialize() -> void:
	var main: Node = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	for i in 60:
		await process_frame

	var player = main.get("player")
	var dir = main.get("director")
	# Walk into the mission so the scene actually starts.
	var story = main.get("story")
	var mission: Dictionary = {}
	var mm: Array = story.missions
	for m in mm:
		if String(m.get("id", "")) == "m02":
			mission = m
			break
	if mission.is_empty():
		print("FAIL no m02")
		quit()
		return
	var mk: Dictionary = mission.get("marker", {})
	var marker := Vector3(float(mk.get("x", 0)), 0.2, float(mk.get("z", 0)))
	player.global_position = marker + Vector3(0, 0, 3.0)
	player.velocity = Vector3.ZERO
	for i in 90:
		await process_frame
	if not dir.active:
		print("scene did not start; active=%s" % str(dir.active))
		quit()
		return

	var hero: Node3D = player.rig
	var other: Node3D = dir.other_rig
	if other == null:
		print("FAIL no other_rig")
		quit()
		return
	var hp: Vector3 = hero.global_position
	var op: Vector3 = other.global_position
	var d := hp.distance_to(op)
	print("hero=%s at %s yaw=%.1f deg" % [
		hero.rig_id, str(hp.snapped(Vector3(0.01, 0.01, 0.01))), rad_to_deg(hero.rotation.y)])
	print("other=%s at %s yaw=%.1f deg" % [
		other.rig_id, str(op.snapped(Vector3(0.01, 0.01, 0.01))), rad_to_deg(other.rotation.y)])
	print("separation %.2f m" % d)

	# Does each face the other? A rig faces its local +Z, so the "face" direction
	# is the rig's own +Z axis rotated into world space.
	var hf := hero.global_transform.basis.z
	var of := other.global_transform.basis.z
	var to_other := (op - hp)
	to_other.y = 0.0
	var to_hero := (hp - op)
	to_hero.y = 0.0
	print("hero faces %.0f deg off the line to partner" % rad_to_deg(
		hf.normalized().angle_to(to_other.normalized())))
	print("other faces %.0f deg off the line to hero" % rad_to_deg(
		of.normalized().angle_to(to_hero.normalized())))
	quit()