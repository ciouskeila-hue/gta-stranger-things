extends SceneTree
## Does the lamps' exposure compensation actually see the environment?
##
## `_exposure_scale` reads `World3D.environment.tonemap_exposure`. If the
## WorldEnvironment does not publish its Environment to the World3D in this
## project, the function silently returns 1.0 and the night clipping comes back
## — and every frame would still "look" plausible, so only a direct read of the
## number can settle it.
##
## Headless.
##
##   & $g --path <proj> --headless -s probe_exposure_scale.gd

var _main: Node3D


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	_main = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(_main)
	for i in 40:
		await process_frame
	var dir: Director = _main.get("director") as Director
	var w3: World3D = _main.get_world_3d()
	print("world3d=%s environment=%s" % [
		str(w3 != null), str(w3 != null and w3.environment != null)])
	if w3 != null and w3.environment != null:
		print("day tonemap_exposure=%.3f" % w3.environment.tonemap_exposure)
	print("DAY  _exposure_scale()=%.4f  expected 1.0000" % float(dir.call("_exposure_scale")))
	_main.call("_toggle_night")
	for i in 5:
		await process_frame
	if w3 != null and w3.environment != null:
		print("night tonemap_exposure=%.3f" % w3.environment.tonemap_exposure)
	print("NIGHT _exposure_scale()=%.4f  expected %.4f" % [
		float(dir.call("_exposure_scale")), 0.66 / maxf(w3.environment.tonemap_exposure, 0.05)])
	_main.call("_toggle_night")
	for i in 5:
		await process_frame
	print("BACK  _exposure_scale()=%.4f" % float(dir.call("_exposure_scale")))