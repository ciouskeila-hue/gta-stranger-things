extends SceneTree
## Is the downloaded clip itself a T-pose?
##
## The three scans render with both arms horizontal in the GAME and not in a bare
## rig, and the only difference is that the game calls `play_action("idle")`. A
## clip override at blend 1.0 replaces the procedural pose outright, so if the
## clip's arms are horizontal the character stands in a T no matter what
## `_place_arm` computed. This measures the clip's own arm geometry.
##
##   & $g --path <proj> -s probe_clip_pose.gd

const LIB := "shooterl"


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	var lib: AnimationLibrary = AnimLib.load_library(LIB)
	if lib == null:
		print("no library")
		quit()
		return
	var names := AnimLib.clips(lib)
	print("=== lib %s  clips=%d" % [LIB, names.size()])
	var hit := 0
	for nm in names:
		var low := String(nm).to_lower()
		if not (low.contains("idle") or low.contains("talk") or low.contains("stand")
				or low.contains("walk")):
			continue
		hit += 1
		var clip: Animation = lib.get_animation(String(nm))
		for t in [0.0, clip.length * 0.5]:
			var g := AnimLib.animated_globals(LIB, clip, t)
			if g.is_empty():
				print("  %-30s no globals" % nm)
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
				out.append("%s dy=%+.3f dx=%+.3f" % [side, wp.y - sp.y, wp.x - sp.x])
			print("  %-28s len=%.2f t=%.2f  %s" % [nm, clip.length, t, "  ".join(out)])
		if hit > 12:
			break
	# What `resolve_clip` actually picks for the two actions the game uses.
	for act in ["idle", "talk", "walk", "run"]:
		var r := AnimLib.resolve_clip(act)
		print("  resolve %-6s -> %s" % [act, str(r)])
	quit()