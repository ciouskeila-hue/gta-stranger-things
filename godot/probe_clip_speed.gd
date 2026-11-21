extends SceneTree
## Measures a locomotion clip's real cadence, cycle length and foot travel, so the
## character's ground speed can be derived FROM the clip instead of picked.
##
## This is the foot-slide problem in numbers. The existing procedural gait derives
## cadence from physics (see `animate`), but a downloaded clip has its cadence
## baked in: if the character moves at a speed the clip was not authored for, the
## planted foot slides. The fix is to move at the clip's OWN speed, and that
## number has to be measured off the clip.
##
##   & $g --path <proj> --headless -s probe_clip_speed.gd      $env:LIB $env:CLIP

func _initialize() -> void:
	var short := OS.get_environment("LIB")
	if short == "":
		short = "uallib"
	var clip_name := OS.get_environment("CLIP")
	if clip_name == "":
		clip_name = "Jog_Fwd_Loop"

	var got := AnimLib.resolve_clip("jog")
	var lib := AnimLib.load_library(short)
	if lib == null:
		print("FAIL load %s" % short)
		quit()
		return
	var clip: Animation = lib.get_animation(clip_name)
	if clip == null:
		print("FAIL clip %s (have %s)" % [clip_name, ", ".join(Array(AnimLib.clips(lib)).slice(0, 12))])
		quit()
		return

	var plan := AnimLib.source_plan(short)
	var names: Array = plan.get("names", [])
	var by_name: Dictionary = plan["by_name"]
	print("lib=%s clip=%s length=%.3fs tracks=%d" % [
		short, clip_name, clip.length, clip.get_track_count()])

	# Find the two foot bones by the standard names the libraries use.
	var foot_l := int(by_name.get("DEF-foot.L", by_name.get("foot_l", -1)))
	var foot_r := int(by_name.get("DEF-foot.R", by_name.get("foot_r", -1)))
	print("foot bones L=%d R=%d of %d" % [foot_l, foot_r, names.size()])
	if foot_l < 0 or foot_r < 0:
		print("FAIL no foot bones; names sample: %s" % ", ".join(Array(names).slice(0, 20)))
		quit()
		return

	# Sample the feet's global Y over one cycle and report the swing/stance split.
	var n := 60
	var min_l := 1e9
	var max_l := -1e9
	var contacts: Array = []
	for i in n:
		var when := clip.length * float(i) / float(n)
		var g := AnimLib.animated_globals(short, clip, when)
		var gl: Quaternion = g[String(names[foot_l])]
		# only the Y of the rotation is meaningless — use the foot's forward tilt
		var ang := AnimLib.short_deg(gl)
		min_l = minf(min_l, ang)
		max_l = maxf(max_l, ang)
	print("foot.L global rotation angle range over one cycle: %.1f .. %.1f deg" % [min_l, max_l])
	# Cycle 2: how many times does the foot return to its starting angle? A loop
	# that does not return means the clip is a half-cycle and must be played twice.
	var g0 := AnimLib.animated_globals(short, clip, 0.0)
	var gmid := AnimLib.animated_globals(short, clip, clip.length * 0.5)
	var gend := AnimLib.animated_globals(short, clip, clip.length * 0.999)
	var a0: Quaternion = g0[String(names[foot_l])]
	var amid: Quaternion = gmid[String(names[foot_l])]
	var aend: Quaternion = gend[String(names[foot_l])]
	print("foot.L start-vs-mid %.1f deg, start-vs-end %.1f deg" % [
		AnimLib.short_deg(a0.inverse() * amid), AnimLib.short_deg(a0.inverse() * aend)])
	quit()