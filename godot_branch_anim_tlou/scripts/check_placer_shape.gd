extends SceneTree
## Unit probe for BuildingPlacer's SHAPE-BASED model selection.
##
## check_town.gd proves the placer runs on the real town, but the only art on
## disk right now is two square-ish GLBs, so every aspect picks the same model
## and a bug in the picker would pass unnoticed. This probe injects synthetic
## models with the proportions the build spec promises (11x9 house, 30x9 row,
## 45x14 wing, ...) and asserts that a footprint is given the model whose plan
## shape actually matches it.
##
## Nothing here loads the GPU or the art: _sources / _models are set directly,
## which is the same state _load_sources() would have produced.

const BuildingPlacerScript := preload("res://scripts/building_placer.gd")

var _pass := 0
var _fail := 0


func _initialize() -> void:
	var p: Node3D = BuildingPlacerScript.new()

	# category -> synthetic model path, with the spec's real metre sizes as the
	# AABB (x = width, z = depth, y = an arbitrary 5 m of height that selection
	# must ignore).
	var specs: Dictionary = {
		"house": ["house_small_gable.glb", 11.0, 9.0],
		"long": ["public_school_wing.glb", 45.0, 14.0],
		"row": ["house_motel_row.glb", 30.0, 9.0],
		"narrow": ["shop_arcade.glb", 12.0, 6.0],
	}
	var sources: Dictionary = {}
	var models: Dictionary = {}
	for cat in specs.keys():
		var spec: Array = specs[cat]
		var path: String = "res://assets/buildings/" + String(spec[0])
		sources[cat] = [path]
		models[path] = {"aabb": AABB(Vector3.ZERO, Vector3(float(spec[1]), 5.0, float(spec[2]))),
			"mesh": null, "tris": 0}
	p.set("_sources", sources)
	p.set("_models", models)

	# A 30 m x 9 m motel parcel says "block". Style points at "shop", which has
	# no model, so the fallback must land on the row model (30x9), NOT the house.
	var pick: String = p._pick_path("block", 0, 30.0 / 9.0)
	_ok("long_parcel_gets_row", pick.ends_with("house_motel_row.glb"), pick.get_file())

	# A 4 x 4 m shed is square. Its nearest shape among the loaded categories is
	# the house model (11x9), not a 45x14 wing.
	pick = p._pick_path("block", 0, 4.0 / 4.0)
	_ok("square_shed_gets_house", pick.ends_with("house_small_gable.glb"), pick.get_file())

	# A 45 x 14 parcel must take the long wing even though "row" is also long.
	pick = p._pick_path("block", 0, 45.0 / 14.0)
	_ok("wing_parcel_gets_long", pick.ends_with("public_school_wing.glb"), pick.get_file())

	# Orientation invariance: the placer only turns in 90 degree steps, so a
	# 9x30 parcel is the same silhouette as 30x9 and must pick the same model.
	var a: String = p._pick_path("block", 0, 30.0 / 9.0)
	var b: String = p._pick_path("block", 0, 9.0 / 30.0)
	_ok("rotated_parcel_same_pick", a == b, "%s vs %s" % [a.get_file(), b.get_file()])

	# A style whose category HAS models must not be overridden by shape: rows
	# stay rows even when the parcel is square, because the style is the stronger
	# signal once art for it exists.
	pick = p._pick_path("row", 0, 1.0)
	_ok("style_category_wins", pick.ends_with("house_motel_row.glb"), pick.get_file())

	# Determinism: same inputs, same answer, every call.
	var first: String = p._pick_path("block", 777, 2.1)
	var again: String = p._pick_path("block", 777, 2.1)
	_ok("deterministic", first == again, first.get_file())

	p.free()
	_done()


func _ok(name: String, cond: bool, extra: String = "") -> void:
	if cond:
		_pass += 1
		print("PASS %s %s" % [name, extra])
	else:
		_fail += 1
		print("FAIL %s %s" % [name, extra])


func _done() -> void:
	print("PLACER SHAPE RESULT: %s %d/%d" % ["OK" if _fail == 0 else "FAIL", _pass, _pass + _fail])
	quit()