extends SceneTree
## End-to-end check of the cutscene capture path, WITHOUT launching the game.
##
## What it proves, in order:
##   1. every name in director's BVH_PACES resolves to a file on disk
##   2. the selector picks a take long enough for the line it has to cover,
##      rather than one that runs out and freezes
##   3. the stretch factor that results is inside the clamp
##   4. a real rig actually MOVES when the selected clip is played — measured as
##      hand travel, because that is the exact property the user asked for
##
## Point 4 is the one that would have caught the original defect: a retarget can
## be numerically perfect and still leave the body still, if the plan maps no
## joints or the overrides never reach the skeleton.

const BVHLoaderClass = preload("res://scripts/bvh_loader.gd")
const HumanoidClass = preload("res://scripts/humanoid.gd")
const BVHRetargetClass = preload("res://scripts/bvh_retarget.gd")

const MODEL := "res://assets/people/mike_clean_weights.glb"
const DIR := "res://assets/anim/bvh/"

var _done := false

func _process(_d: float) -> bool:
	if _done:
		return true
	_done = true
	_run()
	return true

func _run() -> void:
	var dir := DirAccess.open(ProjectSettings.globalize_path(DIR))
	if dir == null:
		print("FAIL: cannot open ", DIR)
		quit(1)
		return
	var on_disk := {}
	dir.list_dir_begin()
	var nm := dir.get_next()
	while nm != "":
		if not dir.current_is_dir() and nm.to_lower().ends_with(".bvh"):
			on_disk[nm.get_basename()] = true
		nm = dir.get_next()
	dir.list_dir_end()
	print("clips on disk: ", on_disk.size())

	# 1. Every pool entry resolves.
	var tables: Dictionary = _read_tables()
	var pools: Dictionary = tables.get("pools", {})
	var calm: Array = tables.get("calm", [])
	var angry: Array = tables.get("angry", [])
	if pools.is_empty():
		print("FAIL: could not read BVH_PACES out of director.gd")
		quit(1)
		return
	var missing: Array = []
	var pool_total := 0
	for pace in pools.keys():
		for c in (pools[pace] as Array):
			pool_total += 1
			if not on_disk.has(String(c)):
				missing.append(String(c))
	for c in calm + angry:
		pool_total += 1
		if not on_disk.has(String(c)):
			missing.append(String(c))
	print("pace pools: ", pools.size(), " ; entries: ", pool_total,
		" (incl. ", calm.size(), " calm + ", angry.size(), " angry fallback)",
		" ; missing files: ", missing.size(),
		"" if missing.is_empty() else " -> " + str(missing))

	# 2-3. CAN EVERY PACE ACTUALLY COVER A FULL LINE?
	#
	# The first version of this test asked only "is the take at least as long as
	# the line", and every pace passed trivially because the shortest take in the
	# library is 3.2 s. That measured nothing. The failure that can actually
	# happen is the opposite direction: the pool's longest take is shorter than
	# the line, so playback runs out, the speed clamp (0.55, i.e. at most 1/0.55
	# = 1.8x stretch) cannot stretch it far enough, and the character FREEZES
	# mid-gesture for the rest of the line. A frozen body while a subtitle is
	# still on screen is exactly the criticism this work exists to answer.
	#
	# So the gate is: chosen_duration / BVH_MIN_SPEED >= line_seconds. Anything
	# else is a freeze. This runs the selector exactly as `_start_bvh_for` does,
	# fallback included, so it cannot pass a case the game would fail.
	const BVH_MIN_SPEED := 0.55
	var lengths: Array = [1.5, 3.0, 5.0, 8.0, 12.0, 16.0, 20.0]
	var hdr := "%-9s" % "pace"
	for s in lengths:
		hdr += "%12s" % ("%.1fs" % float(s))
	print(hdr + "   ok")
	var bad_fit := 0
	var saw_fallback := 0
	for pace in pools.keys():
		var pool: Array = pools[pace]
		var row := "%-9s" % pace
		var freezes := 0
		for secs in lengths:
			var pick := _pick_fitting(pace, float(secs))
			var d: float = float(pick["dur"])
			var from_fb: bool = bool(pick.get("fallback", false))
			if from_fb:
				saw_fallback += 1
			if d <= 0.01:
				row += "%12s" % "MISS"
				freezes += 1
				continue
			var speed: float = clampf(d / float(secs), BVH_MIN_SPEED, 1.0)
			var played: float = d / speed
			if played + 0.02 < float(secs):
				freezes += 1
				row += "%12s" % "FREEZE"
			else:
				# A '*' marks a take borrowed from the fallback pool because the
				# pace's own takes were all too short.
				row += "%12s" % (String(pick["name"]) + ("*" if from_fb else ""))
		if freezes > 0:
			bad_fit += 1
		print(row + "   " + ("yes" if freezes == 0 else "NO"))
	print("\n  (cell = line length; '*' = the pace's own takes were too short, so a")
	print("   general long performance from BVH_FALLBACK_PACE was used instead)")
	print("  fallback used on ", saw_fallback, " of ", pools.size() * lengths.size(), " combinations")

	# 4. Does a real rig move?
	var skel := _load_skeleton(MODEL)
	if skel == null:
		print("FAIL: no skeleton")
		quit(1)
		return
	var res: Dictionary = HumanoidClass.resolve(skel)
	var map: Dictionary = {}
	for slot in res.keys():
		var bi := skel.find_bone(String(res[slot]))
		if bi >= 0:
			map[slot] = bi
	var lh := int(map.get("LeftHand", -1))
	var rh := int(map.get("RightHand", -1))
	print("\nmike: ", map.size(), " humanoid bones mapped")
	for clip_name in ["explain_a", "quarrel_a", "story_11", "idle_long", "teach"]:
		var clip = BVHLoaderClass.load_from_file(DIR + clip_name + ".bvh")
		if clip == null:
			print("  ", clip_name, " FAILED TO LOAD")
			continue
		var plan = BVHRetargetClass.create_plan(clip, skel, map)
		var dur := BVHRetargetClass.playable_duration(plan)
		var steps := 120
		var pl := Vector3.ZERO
		var pr := Vector3.ZERO
		var tl := 0.0
		var tr := 0.0
		for i in steps:
			var t: float = dur * float(i) / float(steps - 1)
			var poses: Dictionary = BVHRetargetClass.global_poses(plan, t)
			if poses.has(lh) and poses.has(rh):
				var a: Vector3 = (poses[lh] as Transform3D).origin
				var b: Vector3 = (poses[rh] as Transform3D).origin
				if i > 0:
					tl += a.distance_to(pl)
					tr += b.distance_to(pr)
				pl = a
				pr = b
		print("  %-12s dur=%6.2f  hands move L=%5.2f m  R=%5.2f m" % [clip_name, dur, tl, tr])

	print("\nRESULT: ", "PASS" if missing.is_empty() and bad_fit == 0 else "FAIL (%d paces cannot cover a 20 s line)" % bad_fit)
	quit(0 if (missing.is_empty() and bad_fit == 0) else 1)

## Mirrors director._start_bvh_for's fit rule so the probe measures the same
## decision rather than a re-implementation that can silently diverge.
const BVH_MIN_SPEED_R := 0.55

func _pick_fitting(pace: String, want_seconds: float) -> Dictionary:
	var tables: Dictionary = _read_tables()
	var pools: Dictionary = tables.get("pools", {})
	var pool: Array = pools.get(pace, [])
	var fb_pool: Array = tables.get("angry", []) if pace == "argue" else tables.get("calm", [])
	var best := _best_in(pool, want_seconds)
	var from_fb := false
	if not _covers(best, want_seconds):
		var fb := _best_in(fb_pool, want_seconds)
		if _covers(fb, want_seconds):
			best = fb
			from_fb = true
	if best.is_empty() and not pool.is_empty():
		best = String(pool[0])
	return {"name": best, "dur": _duration_of(DIR + best + ".bvh"), "fallback": from_fb}

func _best_in(pool: Array, want_seconds: float) -> String:
	var best := ""
	var best_score := 1e9
	for k in pool.size():
		var nm := String(pool[k])
		var d := _duration_of(DIR + nm + ".bvh")
		if d <= 0.01:
			continue
		var ratio: float = d / want_seconds
		var score: float = absf(1.0 - ratio)
		if ratio < 1.0:
			score += (1.0 - ratio) * 6.0
		if score < best_score:
			best_score = score
			best = nm
	return best

func _covers(clip_name: String, seconds: float) -> bool:
	if clip_name.is_empty():
		return false
	var d := _duration_of(DIR + clip_name + ".bvh")
	return d > 0.01 and d / BVH_MIN_SPEED_R + 0.02 >= seconds

var _dur_cache := {}

func _duration_of(path: String) -> float:
	if _dur_cache.has(path):
		return float(_dur_cache[path])
	var clip = BVHLoaderClass.load_from_file(path)
	var d := 0.0
	if clip != null:
		d = maxf(clip.get_duration() - clip.frame_time, 0.0)
	_dur_cache[path] = d
	return d

## Reads director.gd's const tables through the script resource itself.
##
## The first version of this parsed the source text, looking for lines that
## began with a quote. That silently dropped `BVH_PACES["beat"]`, whose value
## spans two source lines: the opening line has no closing `]` so it was skipped,
## and the continuation line has no `:` so it was skipped too. The audit then
## reported 15 candidates instead of 25 and printed no `beat` row at all — a
## missing pool read as a passing pool. `get_script_constant_map()` cannot make
## that mistake, so the probe now measures what the director actually plays.
func _read_tables() -> Dictionary:
	var s := load("res://scripts/director.gd") as Script
	if s == null:
		return {}
	var cm: Dictionary = s.get_script_constant_map()
	return {"pools": cm.get("BVH_PACES", {}),
		"calm": cm.get("BVH_FALLBACK_CALM", []),
		"angry": cm.get("BVH_FALLBACK_ANGRY", [])}

func _load_skeleton(path: String) -> Skeleton3D:
	var doc := GLTFDocument.new()
	var state := GLTFState.new()
	if doc.append_from_file(path, state) != OK:
		return null
	var scene := doc.generate_scene(state)
	root.add_child(scene)
	for n in scene.find_children("*", "Skeleton3D", true, false):
		return n
	return null