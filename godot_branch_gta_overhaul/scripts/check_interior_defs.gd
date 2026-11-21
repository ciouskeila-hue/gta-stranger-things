extends SceneTree
## Smoke test for interior_defs.gd: parse, load, and sanity-check the data.
##   godot --headless --path <project> --script res://scripts/check_interior_defs.gd

const Defs := preload("res://scripts/interior_defs.gd")

var failures: int = 0


func check(cond: bool, msg: String) -> void:
	if cond:
		print("  ok   ", msg)
	else:
		failures += 1
		print("  FAIL ", msg)


func _init() -> void:
	print("interior_defs smoke test")
	var ids: Array[String] = Defs.room_ids()
	check(ids.size() == 9, "room count is 9 (got %d)" % ids.size())

	var total_pieces: int = 0
	var kinds_seen: Dictionary = {}
	for rid: String in ids:
		check(Defs.has_room(rid), "has_room(%s)" % rid)
		var room: Dictionary = Defs.ROOMS[rid]
		var w: float = float(room["width"])
		var d: float = float(room["depth"])
		var h: float = float(room["height"])
		check(w > 1.0 and d > 1.0 and h > 1.0, "%s dims > 1 m (%.2f x %.2f x %.2f)" % [rid, w, d, h])
		check(Defs.height_of(rid) == h, "%s height_of() agrees" % rid)

		var pieces: Array = room["furniture"]
		check(pieces is Array, "%s furniture is Array" % rid)
		var inside: int = 0
		for piece: Variant in pieces:
			var p: Dictionary = piece
			var kind: StringName = p["kind"]
			var pos: Vector3 = p["pos"]
			var size: Vector3 = p["size"]
			check(Defs.FURNITURE_KINDS.has(kind), "%s/%s kind registered" % [rid, kind])
			# every piece must sit inside the room footprint (allow 1 cm slop)
			var hw: float = w * 0.5
			var hd: float = d * 0.5
			var cx: float = float(room["centre"].x)
			var cz: float = -float(room["centre"].y)
			if absf(pos.x - cx) <= hw + 0.01 and absf(pos.z - cz) <= hd + 0.01:
				inside += 1
			check(size.x > 0.0 and size.y > 0.0 and size.z > 0.0,
				"%s/%s has positive size" % [rid, kind])
			kinds_seen[kind] = true
		check(inside == pieces.size(),
			"%s all %d pieces inside footprint (in=%d)" % [rid, pieces.size(), inside])
		total_pieces += pieces.size()

	check(total_pieces == 455, "total furniture pieces is 455 (got %d)" % total_pieces)
	check(kinds_seen.has(&"arcade"), "arcade kind present")
	check(kinds_seen.has(&"counter"), "counter kind present")
	check(kinds_seen.has(&"chair"), "chair kind present")

	# helper behaviour
	check(Defs.furniture_of("Arcade_Room_00", &"counter").size() == 3,
		"Arcade counters == 3")
	check(Defs.furniture_of("Nope_Room_99", &"chair").is_empty(),
		"missing room returns empty")
	check(Defs.height_of("Nope_Room_99") == Defs.WALL_HEIGHT, "missing room height fallback")

	var v: Vector3 = Defs.to_godot_position(Vector3(1.0, 2.0, 3.0))
	check(v == Vector3(1.0, 3.0, -2.0), "to_godot_position maps Z-up -> Y-up")

	print("\n%s (%d failures)" % ["PASS" if failures == 0 else "FAIL", failures])
	quit(0 if failures == 0 else 1)
