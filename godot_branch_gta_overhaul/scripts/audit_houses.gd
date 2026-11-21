extends SceneTree
## Residential audit: fly to a cluster of 4x4 m house parcels and look at them.

const OUT := "res://shots/audit"


func _initialize() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	for i in 60:
		await process_frame
	var pcam: Camera3D = main.get("camera") as Camera3D
	if pcam:
		pcam.current = false
	var cam := Camera3D.new()
	cam.far = 4000.0
	cam.fov = 60.0
	get_root().add_child(cam)
	cam.current = true

	var f := FileAccess.open("res://data/world3d.json", FileAccess.READ)
	var town: Dictionary = JSON.parse_string(f.get_as_text())
	f.close()
	var wb_w := float(town.get("worldW", 672))
	var wb_d := float(town.get("worldD", 384))
	var entries: Array = town.get("buildings", [])

	# Pick the densest cluster of small house parcels: bucket by 40 m cell.
	var buckets: Dictionary = {}
	for e in entries:
		if String(e.get("style", "")) != "house":
			continue
		var cx: float = float(e["x"]) + float(e["w"]) * 0.5
		var cy: float = float(e["y"]) + float(e["d"]) * 0.5
		var key := "%d_%d" % [int(cx / 40.0), int(cy / 40.0)]
		if not buckets.has(key):
			buckets[key] = []
		var arr: Array = buckets[key]
		arr.append(Vector2(cx, cy))
	var best_key := ""
	var best_n := 0
	for k in buckets.keys():
		var arr2: Array = buckets[k]
		if arr2.size() > best_n:
			best_n = arr2.size()
			best_key = String(k)
	print("densest house cluster %s with %d parcels" % [best_key, best_n])
	var cells: Array = buckets[best_key]
	var sx := 0.0
	var sy := 0.0
	for v in cells:
		sx += (v as Vector2).x
		sy += (v as Vector2).y
	var cx2: float = sx / cells.size() - wb_w * 0.5
	var cz2: float = sy / cells.size() - wb_d * 0.5

	var views: Array = [
		[Vector3(cx2, 22.0, cz2 + 34.0), Vector3(cx2, 2.0, cz2), "houses_aerial"],
		[Vector3(cx2 - 2.0, 1.7, cz2 + 12.0), Vector3(cx2, 4.0, cz2), "houses_street"],
		[Vector3(cx2 + 24.0, 1.7, cz2 + 22.0), Vector3(cx2, 3.0, cz2), "houses_side"],
	]
	for v in views:
		var eye: Vector3 = v[0]
		var look: Vector3 = v[1]
		cam.global_position = eye
		cam.look_at(look, Vector3.UP)
		for i in 10:
			await process_frame
		var img := get_root().get_texture().get_image()
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(String(v[2]) + ".png")))
		print("shot ", v[2])
	quit()