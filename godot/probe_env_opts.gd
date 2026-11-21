extends SceneTree
## The perf matrix says SSAO + SSIL cost ~63 ms of the 134 ms baseline on this
## Intel UHD 620 — nearly half the frame — while shadow maps cost ~30 ms. The
## user's brief is explicit that image quality need not be AAA but smoothness
## must be, so the question is not "turn them off" but "which cheaper mode of
## the same effect still exists in this build".
##
## Enumerate the real Environment properties instead of assuming the 4.x names.
## Godot deprecated several AO/SSIL knobs and replaced them with half-resolution
## variants; using a removed name silently does nothing, which would look exactly
## like "the setting made no difference".

func _initialize() -> void:
	var env := Environment.new()
	print("=== Environment properties mentioning ao / ssil / ssr / scaling ===")
	for p in env.get_property_list():
		var nm := String(p.get("name", ""))
		if nm.contains("ssao") or nm.contains("ssil") or nm.contains("ssr") \
				or nm.contains("use_half") or nm.contains("sdfgi"):
			print("  %-44s type=%-8s hint=%s" % [nm,
				str(p.get("type")), String(p.get("hint_string", ""))])
	print("=== values on a fresh Environment ===")
	for nm in ["ssao_enabled", "ssao_radius", "ssao_intensity", "ssao_power",
			"ssao_detail", "ssao_half_size", "ssao_light_affect", "ssao_ao_channel_affect",
			"ssil_enabled", "ssil_radius", "ssil_intensity", "ssil_sharpness",
			"ssil_normal_rejection", "ssil_half_size",
			"ssr_enabled", "ssr_max_steps", "ssr_fade_in", "ssr_fade_out",
			"sdfgi_enabled"]:
		var v: Variant = env.get(nm)
		print("  %-44s = %s" % [nm, "<no property>" if v == null else str(v)])
	env.free()
	quit()