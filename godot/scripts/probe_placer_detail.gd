extends SceneTree
## Per-instance detail for the models the placer places today: which footprint
## metres they were fitted to, what uniform scale came out, and which way the
## deterministic yaw points them. Used to decide whether the commercial models
## need dedicated lots and a street-facing rotation.

const PlacerScript := preload("res://scripts/building_placer.gd")

## Measured model extents (probe_new_models.gd output), metres.
const MODEL_SIZE := {
	"shop_main_street.glb": Vector2(16.0, 9.0),
	"shop_corner_diner.glb": Vector2(14.0, 11.0),
	"shop_grocery.glb": Vector2(18.0, 14.0),
	"shop_arcade.glb": Vector2(12.0, 6.0),
	"public_police_station.glb": Vector2(14.0, 12.0),
	"shop_hardware.glb": Vector2(18.0, 12.0),
	"public_library.glb": Vector2(16.0, 14.0),
}


func _initialize() -> void:
	var town: Dictionary = JSON.parse_string(
		FileAccess.get_file_as_string("res://data/town.json"))
	var entries: Array = town["buildings"]

	var p := PlacerScript.new()
	get_root().add_child(p)
	var cbx := func(x: float) -> float: return x - 336.0
	var cbz := func(z: float) -> float: return z - 192.0
	p.place(town, cbx, cbz)
	var st: Dictionary = p.get_placement_stats()
	print("TOTAL instances=%d" % int(st["instances"]))

	# Re-derive the placer's own choice for each entry, mirroring its hash, so the
	# report covers footprints rather than just totals. The placer does not expose
	# per-instance data, so the same arithmetic is repeated here.
	print("--- per footprint, for the 7 commercial/public models ---")
	var shown := 0
	for i in entries.size():
		var e: Dictionary = entries[i]
		var id: int = int(e.get("id", i))
		var style: String = String(e.get("style", "house"))
		var ew: float = float(e.get("w", 1))
		var ed: float = float(e.get("d", 1))
		var bhash: int = absi(id * 2654435761)
		var path: String = p.call("_pick_path", style, bhash >> 5, ew / maxf(0.001, ed))
		if path == "":
			continue
		var fname: String = path.get_file()
		if not MODEL_SIZE.has(fname):
			continue
		var ms: Vector2 = MODEL_SIZE[fname]
		var quarter: int = bhash % 4
		var even: bool = (quarter % 2) == 0
		var fit_x: float = ew if even else ed
		var fit_z: float = ed if even else ew
		var s: float = minf(fit_x / ms.x, fit_z / ms.y)
		var clamped: String = ""
		if s > 3.0:
			clamped = " (MAX)"
		elif s < 0.6:
			clamped = " (MIN)"
		print("  %s  fp=(%.0f x %.0f)@(%d,%d) yaw=%d scale=%.2f%s" % [
			fname, ew, ed, int(e.get("x", 0)), int(e.get("y", 0)),
			quarter * 90, s, clamped])
		shown += 1
	print("commercial/public footprints: %d" % shown)
	quit()