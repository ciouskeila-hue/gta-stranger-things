extends SceneTree
## `directional_shadow_size` is NOT a DirectionalLight3D property in this build
## (assigning it errors), even though `rendering/lights_and_shadows/
## directional_shadow/size` exists as a project setting. Find what the light
## actually exposes, so the quality ladder degrades real knobs rather than
## silently doing nothing.

func _initialize() -> void:
	var l := DirectionalLight3D.new()
	print("=== DirectionalLight3D shadow-related properties ===")
	for p in l.get_property_list():
		var nm := String(p.get("name", ""))
		if nm.contains("shadow") or nm.contains("fog"):
			print("  %-46s type=%-3s hint=%s" % [nm, str(p.get("type")),
				String(p.get("hint_string", ""))])
	print("=== project settings ===")
	for k in ["rendering/lights_and_shadows/directional_shadow/size",
			"rendering/lights_and_shadows/directional_shadow/soft_shadow_filter_quality",
			"rendering/lights_and_shadows/directional_shadow/16_bits"]:
		print("  %-66s = %s" % [k, str(ProjectSettings.get_setting(k, "<unset>"))])
	l.free()
	quit()