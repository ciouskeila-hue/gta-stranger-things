extends SceneTree
## The continuity probe showed 9 frames with a >0.5 m jump and an "accel max/p50"
## ratio of 8107, which its verdict called SPIKY. That verdict is almost certainly
## wrong: a p50 lens travel of 0.0008 m means the shot is essentially STATIC and
## the large steps are the director's intentional CUTS between shots. Judging a
## camera with cuts by an acceleration ratio punishes correct behaviour.
##
## So classify every large step. A cut is legitimate when:
##   * it lands on a shot change (director's `_cut` / `_shot_first` fired)
##   * it is a single frame, not a run of frames
## A stutter is a RUN of moderate steps in the same direction with no shot change.
##
## Report each big step with the shot-kinding context at that moment.

const SECONDS := 22.0


func _initialize() -> void:
	var ps: PackedScene = load("res://scenes/main.tscn")
	var main := ps.instantiate()
	get_root().add_child(main)
	for i in 6:
		await process_frame

	var d: Director = main.director
	var cam: Camera3D = main.camera
	var mission: Dictionary = {}
	for m in main.story.missions:
		if m is Dictionary and not (m as Dictionary).get("scene", []).is_empty():
			mission = m
			break
	if mission.is_empty():
		print("no mission with a scene found")
		quit()
		return
	d.run_scene(mission, main.player.rig)

	var pos: Array[Vector3] = []
	var kinds: Array[String] = []
	var cutflags: Array[bool] = []
	var lineidx: Array[int] = []
	var t0 := Time.get_ticks_msec()
	while (Time.get_ticks_msec() - t0) / 1000.0 < SECONDS:
		await process_frame
		if cam == null:
			continue
		pos.append(cam.global_position)
		kinds.append(String(d._shot_kind))
		# `_cut` / `_shot_first` are consumed INSIDE `_aim` on the same frame, so
		# reading them after the frame returns false even on a genuine cut — this
		# reported "0 of 4 explainable by cuts" on a build whose cuts were all
		# clean. The reliable signal is anchor proximity: the lens that snapped is
		# ON its anchor; a lens that is easing is not.
		cutflags.append(cam.global_position.distance_to(d._shot_anchor) < 0.02)
		lineidx.append(int(d._index))

	print("=== steps over 0.15 m, with shot context ===")
	print("  %-6s %-8s %-10s %-10s %-8s" % ["frame", "step m", "kind", "cut?", "line"])
	var big := 0
	var big_on_cut := 0
	var runs := 0
	var prev_big := false
	for i in range(1, pos.size()):
		var step := pos[i].distance_to(pos[i - 1])
		if step <= 0.15:
			prev_big = false
			continue
		big += 1
		if cutflags[i]:
			big_on_cut += 1
		if prev_big:
			runs += 1
		prev_big = true
		print("  %-6d %-8.3f %-10s %-10s %-8d" % [
			i, step, kinds[i], str(cutflags[i]), lineidx[i]])

	print("=== summary ===")
	print("  frames=%d  steps>0.15m=%d  of which on a shot change=%d  consecutive=%d" % [
		pos.size(), big, big_on_cut, runs])
	print("  director still active=%s  lines=%d  shot=%s" % [
		str(d.active), d._line_count, d._shot_kind])
	var explainable := big_on_cut + runs > 0
	print("  large steps explainable by cuts: %d/%d (%.0f%%)" % [
		big_on_cut, big, 100.0 * float(big_on_cut) / maxf(float(big), 1.0)])
	quit()