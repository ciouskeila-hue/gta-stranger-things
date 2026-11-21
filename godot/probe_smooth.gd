extends SceneTree
## Two things decide whether motion READS as smooth, and both are engine-level
## settings rather than anything in the gameplay code:
##
##   1. physics interpolation — the hero moves in _physics_process (60 Hz) while
##      the camera runs in _process (unbounded). Without interpolation a 144 Hz
##      display samples a 60 Hz character and the whole world judders, which is
##      exactly what "not smooth" describes.
##   2. the physics backend — Jolt resolves contacts far better than the default
##      solver, and it is a free built-in module in this build.
##
## Check which of these this build actually offers, by reading the settings it
## declares rather than by assuming an API exists.

func _initialize() -> void:
	var want := [
		"physics/common/physics_interpolation",
		"physics/common/physics_jitter_fix",
		"physics/3d/physics_engine",
		"physics/3d/run_on_separate_thread",
		"physics/common/physics_ticks_per_second",
		"rendering/anti_aliasing/quality/msaa_3d",
		"rendering/anti_aliasing/quality/screen_space_aa",
		"rendering/anti_aliasing/quality/use_taa",
		"rendering/scaling_3d/mode",
		"rendering/scaling_3d/scale",
		"rendering/textures/default_filters/anisotropic_filtering_level",
	]
	var declared := {}
	for p in ProjectSettings.get_property_list():
		declared[String(p.get("name", ""))] = p
	for k in want:
		var has: bool = declared.has(k)
		var val := str(ProjectSettings.get_setting(k, "<missing>"))
		var hint := String((declared.get(k, {}) as Dictionary).get("hint_string", ""))
		print("%-58s present=%-5s value=%s%s" % [k, str(has), val,
			("  options=" + hint) if hint != "" else ""])

	print("=== physics interpolation API ===")
	var win: Window = get_root()
	print("  ProjectSettings.get_setting returns real type = %s" %
		str(ProjectSettings.get_setting("physics/common/physics_interpolation", null) != null))
	# Does the engine expose Node3D physics interpolation toggles?
	print("  Node3D has physics_interpolation_mode = %s" % str(
		"physics_interpolation_mode" in Node3D.new()))
	print("  SceneTree has physics_interpolation = %s" % str(
		"physics_interpolation" in ProjectSettings))
	quit()