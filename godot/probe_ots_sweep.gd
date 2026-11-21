extends SceneTree
## Sweeps the over-the-shoulder framing parameters and scores the result.
##
## The captured GIF exposed the shot: with the pair 1.61 m apart and the lens
## 1.30 m BEHIND the anchor, the speaker sat 2.91 m out and his head came out at
## ~91 px of a 900 px frame — eight percent. That is a two-shot with a foreground
## blob, not an over-the-shoulder single. `_clear_of_walls` and the anchor guard
## were both about keeping the lens OUT of people; nothing ever asked whether the
## person being spoken TO was big enough to read as a face.
##
## The three numbers that decide it are OTS_BACK (how far behind the anchor the
## lens sits), OTS_OUT (how far to the side) and the conversation FOV, and they
## trade off against each other: back further = speaker smaller; out further =
## anchor leaves the frame entirely and the shot becomes a clean single. Swept in
## analysis here rather than guessed, because the analytic version of this got it
## wrong twice.
##
## Reports the best candidates by how close the subject's head comes to 26% of
## frame height while the anchor still straddles the frame edge (16-30 deg off
## axis, with the horizontal half-angle of the lens as the upper bound).

const SEP_TARGET := 1.61


## m02 is finished on this save, so the world only unlocks m01/m03. Move the save
## aside for the run and put it back afterwards.
const SAVE_REL := "user://season1.json"
const BACKUP_REL := "user://probe_sweep_backup.json"


func _initialize() -> void:
	if FileAccess.file_exists(SAVE_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(SAVE_REL),
			ProjectSettings.globalize_path(BACKUP_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(SAVE_REL))
	var main: Node3D = load("res://scenes/main.tscn").instantiate()
	get_root().add_child(main)
	for i in 8:
		await process_frame

	var story: Story = main.get("story") as Story
	var player: Player = main.get("player") as Player
	var dir: Director = main.get("director") as Director
	var cam: Camera3D = main.get("camera") as Camera3D
	var mission := {}
	for m in story.available():
		if String((m as Dictionary).get("id", "")) == "m02":
			mission = m
	if mission.is_empty():
		print("m02 not available")
		quit()
		return
	var marker: Vector3 = story.marker_world(mission)
	player.global_position = marker + Vector3(0, 0.3, 14.6)
	player.rig.global_position = player.global_position
	for i in 3:
		await process_frame
	dir.run_scene(mission, player.rig)
	await process_frame
	for i in 20:
		await process_frame
	var other: Node3D = dir.other_rig
	if other == null:
		print("no other rig")
		quit()
		return

	var hero_head: Vector3 = player.rig.call("head_position")
	var other_head: Vector3 = other.call("head_position")
	var hero_h := float(player.rig.get("height"))
	var other_h := float(other.get("height"))
	# Matches director.gd exactly: `axis` points ANCHOR -> SUBJECT, so moving the
	# lens `-axis * back` puts it on the far side of the anchor. Getting the sign
	# backwards parks the lens between the two people instead, which is what the
	# first run of this probe did — every candidate then measured 110-150 degrees
	# off-axis for the anchor, i.e. behind the camera.
	var hero_is_subject := true
	var anchor_head: Vector3 = other_head
	var axis := hero_head - anchor_head
	axis.y = 0.0
	var sep := axis.length()
	axis = axis.normalized()
	var side := Vector3(-axis.z, 0, axis.x)
	print("sep=%.2f m  hero_h=%.2f  other_h=%.2f  vp=%s" % [
		sep, hero_h, other_h, str(cam.get_viewport().get_visible_rect().size)])

	# "hero speaks" means the OTHER person is the anchor and the hero is the
	# subject; that is the shot the GIF showed.
	var subject := hero_head
	var anchor := other_head
	var subj_h := hero_h
	var anch_h := other_h

	var rows: Array = []
	var skips := 0
	var vh := cam.get_viewport().get_visible_rect().size.y
	var vw := cam.get_viewport().get_visible_rect().size.x
	for back in [0.10, 0.18, 0.26, 0.34, 0.44, 0.56]:
		for out in [0.34, 0.42, 0.50, 0.58, 0.66]:
			for fov in [17.0, 19.0, 21.0, 23.0, 26.0, 30.0]:
				var want: Vector3 = anchor - axis * float(back) + side * float(out)
				# Lens just above the ANCHOR's shoulder, not at the subject's eye
				# height. The pair differ by 39 cm here (1.45 vs 1.84 m); tying the
				# height to the subject drops the lens to the tall listener's chest
				# and every shot looks up the speaker's nose.
				want.y = anchor.y + 0.10
				var aim := Vector3(subject.x, subject.y - 0.14, subject.z)
				# Project by hand rather than through `unproject_position`. The
				# camera's projection matrices are cached until the next frame, so
				# sweeping `cam.fov` / `cam.global_position` in one frame made every
				# candidate report the FIRST candidate's numbers — 100 combinations
				# all returned "97 px", which is not a measurement of anything.
				var basis := _basis_looking_at(want, aim)
				var fwd: Vector3 = -basis.z
				var tan_v := tan(deg_to_rad(float(fov) * 0.5))
				var s_px := _head_px(basis, want, fwd, tan_v, vh, subject, subj_h)
				var a_px := _head_px(basis, want, fwd, tan_v, vh, anchor, anch_h)
				if a_px < 0.0:
					a_px = 0.0
				if s_px < 0.0:
					if rows.is_empty() and skips < 4:
						skips += 1
						print("skip back=%.2f out=%.2f fov=%.0f  subj behind lens" % [
							float(back), float(out), float(fov)])
					continue
				var off_a := rad_to_deg(fwd.angle_to((anchor - want).normalized()))
				var off_s := rad_to_deg(fwd.angle_to((subject - want).normalized()))
				# Horizontal half-angle of the lens on this aspect.
				var half_h := rad_to_deg(atan(tan_v * vw / vh))
				# What the anchor's head occupies as a fraction of frame HEIGHT.
				var anchor_frac := a_px / vh
				# The anchor must sit in the OUTER band of the frame — past 70% of the
				# horizontal half-angle so its head is at the border — and may not be
				# enormous. The previous score only asked "is it inside the frame at
				# all", and the winner was a listener whose torso filled 60% of the
				# picture with the speaker hidden behind it.
				var border := off_a / maxf(half_h, 0.001)
				var score := absf(anchor_frac - 0.22) * 100.0 + absf(border - 0.85) * 8.0
				if border > 1.02:
					score += 10.0                                  # anchor off frame entirely
				if off_s > 6.0:
					score += 4.0                                   # subject not centred
				# Subject head should be ~18-20% of frame height: readable mouth
				# without the shot becoming a portrait of one person.
				var subj_frac := s_px / vh
				score += absf(subj_frac - 0.19) * 60.0
				rows.append({"back": float(back), "out": float(out), "fov": float(fov),
					"score": score, "frac": subj_frac, "s_px": s_px, "a_px": a_px,
					"off_a": off_a, "off_s": off_s, "half": half_h,
					"anch_frac": anchor_frac})

	rows.sort_custom(func(a, b): return float(a["score"]) < float(b["score"]))
	print("  back   out   fov | subj head  frac | anch head  frac | off_anch / half | score")
	for i in mini(14, rows.size()):
		var r: Dictionary = rows[i]
		print("  %4.2f  %4.2f  %4.0f |  %5.0f px  %4.1f%% |  %5.0f px  %4.1f%% | %5.1f / %5.1f | %.2f" % [
			float(r["back"]), float(r["out"]), float(r["fov"]),
			float(r["s_px"]), float(r["frac"]) * 100.0,
			float(r["a_px"]), float(r["anch_frac"]) * 100.0,
			float(r["off_a"]), float(r["half"]), float(r["score"])])
	if FileAccess.file_exists(BACKUP_REL):
		DirAccess.copy_absolute(ProjectSettings.globalize_path(BACKUP_REL),
			ProjectSettings.globalize_path(SAVE_REL))
		DirAccess.remove_absolute(ProjectSettings.globalize_path(BACKUP_REL))
	quit()


## The basis a Camera3D ends up with after `look_at(target, UP)`: -Z toward the
## target, +Y up-ish, +X = Y cross Z.
func _basis_looking_at(eye: Vector3, target: Vector3) -> Basis:
	var z := (eye - target).normalized()
	var x := Vector3.UP.cross(z)
	if x.length() < 1e-5:
		x = Vector3.RIGHT
	x = x.normalized()
	var y := z.cross(x)
	return Basis(x, y, z)


## Screen height of a head, in viewport pixels, under a perspective lens of
## vertical half-angle `atan(tan_v)`. `head` is the head's top; `h` is the rig's
## full standing height, and a head is HEAD_FRACTION of it.
func _head_px(basis: Basis, eye: Vector3, fwd: Vector3, tan_v: float,
		vh: float, head: Vector3, h: float) -> float:
	var rel := head - eye
	# `fwd` is the viewing direction, so a point in front of the lens has a
	# POSITIVE dot. The first version negated it as well and every candidate read
	# as "behind the lens", which is how a whole sweep returned nothing.
	var z := rel.dot(fwd)                        # depth along the view axis
	if z <= 0.02 or h < 0.1:
		return -1.0
	var y0 := rel.dot(basis.y) / z / tan_v * vh * 0.5
	var rel2 := (head - Vector3(0, h * 0.11, 0)) - eye
	var y1 := rel2.dot(basis.y) / z / tan_v * vh * 0.5
	return absf(y0 - y1)