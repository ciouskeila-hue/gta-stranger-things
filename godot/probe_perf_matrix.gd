extends SceneTree
## Baseline is 7.7 fps at 1600x900 on this Intel UHD 620. At that rate nothing
## can read as smooth, so the first job is to find out WHAT costs the time,
## measured one toggle at a time rather than by guessing.
##
## Each configuration boots the real scene fresh (a shared world would keep
## whatever the previous config cached), runs briefly, and reports the median
## frame time. The delta against the baseline is that setting's cost.
##
## Run windowed. Results are printed AND written to perf_matrix.log.

const SECONDS := 4.0
const OUT := "res://perf_matrix.log"

var _log: FileAccess


func _initialize() -> void:
	_log = FileAccess.open(ProjectSettings.globalize_path(OUT), FileAccess.WRITE)
	_say("=== perf matrix (median frame time, lower is better) ===")
	var results: Array = []
	for cfg in _configs():
		var t := await _measure(cfg)
		results.append([String(cfg["name"]), t])
		_say("%-28s %6.2f ms  (%5.1f fps)" % [String(cfg["name"]), t, 1000.0 / maxf(t, 0.001)])
	results.sort_custom(func(a, b): return float(a[1]) < float(b[1]))
	_say("--- best first ---")
	for r in results:
		_say("  %-28s %6.2f ms" % [String(r[0]), float(r[1])])
	_log.close()
	quit()


func _configs() -> Array:
	# name, and the settings to force AFTER the scene has built its environment.
	return [
		{"name": "baseline", "kill": {}},
		{"name": "no_ssao", "kill": {"ssao": true}},
		{"name": "no_ssil", "kill": {"ssil": true}},
		{"name": "no_ssao+ssil", "kill": {"ssao": true, "ssil": true}},
		{"name": "no_fog", "kill": {"fog": true}},
		{"name": "no_shadows", "kill": {"shadows": true}},
		{"name": "no_ssao+ssil+shadows", "kill": {"ssao": true, "ssil": true, "shadows": true}},
		{"name": "half_res_scale", "kill": {"scale": 0.6}},
		{"name": "all_off", "kill": {"ssao": true, "ssil": true, "shadows": true,
			"fog": true, "scale": 0.6}},
	]


func _measure(cfg: Dictionary) -> float:
	var ps: PackedScene = load("res://scenes/main.tscn")
	var main := ps.instantiate()
	get_root().add_child(main)
	await process_frame
	await process_frame
	await process_frame
	_apply(main, cfg["kill"] as Dictionary)
	# Let the pipeline settle after the change before sampling.
	for i in 6:
		await process_frame
	var dts: Array[float] = []
	var t0 := Time.get_ticks_msec()
	while true:
		await process_frame
		dts.append(get_root().get_process_delta_time())
		if (Time.get_ticks_msec() - t0) / 1000.0 > SECONDS:
			break
	main.queue_free()
	await process_frame
	await process_frame
	dts.sort()
	if dts.is_empty():
		return 999.0
	return dts[dts.size() / 2] * 1000.0


func _apply(main: Node, kill: Dictionary) -> void:
	var env: Environment = null
	for c in main.get_children():
		if c is WorldEnvironment:
			env = (c as WorldEnvironment).environment
	if env != null:
		if bool(kill.get("ssao", false)):
			env.ssao_enabled = false
		if bool(kill.get("ssil", false)):
			env.ssil_enabled = false
		if bool(kill.get("fog", false)):
			env.fog_enabled = false
	if bool(kill.get("shadows", false)):
		for c in main.get_children():
			if c is DirectionalLight3D:
				(c as DirectionalLight3D).shadow_enabled = false
			if c is Node3D:
				for cc in c.get_children():
					if cc is DirectionalLight3D:
						(cc as DirectionalLight3D).shadow_enabled = false
	if kill.has("scale"):
		get_root().scaling_3d_scale = float(kill["scale"])


func _say(s: String) -> void:
	print(s)
	if _log:
		_log.store_line(s)