extends SceneTree

func _initialize() -> void:
	await _run()
	quit()

func _run() -> void:
	var lib: AnimationLibrary = AnimLib.load_library("ual2")
	var names := AnimLib.clips(lib)
	print("LIB ual2 clips=%d" % names.size())
	var want := ["Idle_No", "Walk_Carry", "Idle", "Talk"]
	for nm in names:
		if not want.has(String(nm)):
			continue
		var clip: Animation = lib.get_animation(String(nm))
		for t in [0.0, clip.length * 0.5]:
			var g := AnimLib.animated_globals("ual2", clip, t)
			if g.is_empty():
				print("  %s no globals" % nm)
				continue
			var out: Array = []
			for side in ["l", "r"]:
				var sname := ""
				var wname := ""
				for k in g:
					var kl := String(k).to_lower()
					if kl.contains("upperarm") and kl.ends_with("_" + side):
						sname = String(k)
					if kl.contains("hand") and kl.ends_with("_" + side):
						wname = String(k)
				if sname == "" or wname == "":
					out.append("%s:-" % side)
					continue
				var sp: Vector3 = (g[sname] as Transform3D).origin
				var wp: Vector3 = (g[wname] as Transform3D).origin
				out.append("%s dy=%+.3f dz=%+.3f dx=%+.3f" % [side, wp.y - sp.y, wp.z - sp.z, wp.x - sp.x])
			print("  %-16s len=%.2f t=%.2f  %s" % [nm, clip.length, t, "  ".join(out)])
	print("keys sample: %s" % str(names.slice(0,10)))
	quit()
