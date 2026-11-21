class_name Director
extends Node
## Runs a mission's conversation: spawns the other speaker, parks the camera in
## an over-the-shoulder frame, plays the lines with lip-sync and gestures, and
## hands control back afterwards.
##
## The browser build did this by lerping the orbit camera and setting a 40°
## conversation lens. Same idea here, but the camera is driven explicitly (the
## player controller stands down via a meta flag) so the framing is stable and
## the shot never fights mouse input.

signal scene_finished

const BVHLoaderClass = preload("res://scripts/bvh_loader.gd")
## The speed clamp lives on the rig, because the rig is what actually applies it.
## Reading it from there rather than duplicating the number means the selector
## can never disagree with the playback about how far a take can be stretched.
const RigClass = preload("res://scripts/rig.gd")

## Lens the scene opens on, before the first shot picks its own (below). A solo
## scene has nobody to shoot over, so it stays wide enough to keep the hero and
## the street in the same picture.
const CONVERSATION_FOV := 32.0
const GAMEPLAY_FOV := 62.0
## Lens per shot kind. One field of view for a whole conversation cannot serve
## both a wide that has to show the street and a single that has to show a mouth.
## At the old single shared 32-degree lens the establishing shot was fine and the
## over-the-shoulder singles put the speaker's head at 8% of frame height — about
## 70 px of a 900 px frame, where a mouth is two pixels and the lip-sync the story
## is meant to show is invisible. The wide keeps 32; the singles get their own.
const WIDE_FOV := 32.0
const OTS_FOV := 34.0
const REACTION_FOV := 26.0
## How far apart the two speakers stand. The first cut used 2.4 m, which put the
## listener's face at about 8% of frame height — nowhere near enough to see a
## mouth open. 1.9 m is also closer to how people actually stand talking.
const SEPARATION := 1.9
## How close the conversation lens may ever be to the speaker's chest. See the
## call site in update_cutscene_camera; anything under about a metre is a
## close-up of a face instead of a shot of two people talking.
const MIN_STANDOFF := 1.05
## How close the lens may ever come to the ANCHOR (the listener whose shoulder
## the shot looks over). MIN_STANDOFF guards the subject; nothing guarded this
## one, and a wall behind the listener slid the lens back along the sightline —
## which is straight through the listener's own body. Measured on m02's second
## ots shot: cam->anchor 0.47 m, so the listener's head and shoulders filled half
## the frame while the person actually speaking stood 1.87 m away, his mouth a
## handful of pixels. A shoulder at the frame edge is about a metre away.
const ANCHOR_MIN := 0.95
const LINE_SECONDS := 1.0          # read time per 3 characters, floored

## Captured conversation performances, used INSTEAD of the procedural gesture
## library while a scene is running. Every file listed passed the batch audit in
## `probe_bvh_batch.gd`: rest deviation 0.04 deg, zero isolated-jerk frames after
## repair, both hands travelling metres over the take.
##
## `hand_frac` is the share of the take in which a hand sits within 13 cm of its
## own hip — the hands-in-pockets configuration the whole of this work exists to
## get rid of. Measured: the procedural `hang` pose held at 1.00.
##
## APPARENT MOTION IS NOT THE ONLY FILTER. `rig.gd:_update_bvh` writes every
## mapped bone at its REST origin and carries only ROTATION — root translation is
## deliberately dropped, because a cutscene is two people standing still. So a
## clip that walks forward, played here, swings the legs while the body stays
## put: the feet slide across the ground. `tools/bvh_hips_travel.py` measures
## that, and it rejected most of the newest batch:
##
##   man_walk_sidewalk          18.00 m in 20.0 s   0.90 m/s   treadmill
##   man_walk_listening_music   16.54 m in 11.9 s   1.39 m/s   treadmill
##   man_walk_rural_path        10.41 m in  8.7 s   1.20 m/s   treadmill
##   couple_exercise_track       5.83 m in 15.7 s   0.37 m/s   borderline
##   man_walk_riverside_break    4.05 m in 20.0 s   0.20 m/s   borderline
##   man_walk_forest_path        3.19 m in 11.7 s   0.27 m/s   borderline
##
## Those six are good captures used in the WRONG place — they are for a walking
## character, which needs root motion this layer does not provide. None of them
## is in a pool below. The ones that passed both tests: hands travelling AND
## feet planted (`person_stretch_beach` 0.20 m over 20 s, `man_talking_chroma`
## 0.01 m). `therapist_talking` is planted but its hands move 0.004 m — a filter
## on drift alone would have let it in and quietly restored a still body.
##
## The lists are chosen by what the line is DOING, not by which file was longest.
const BVH_PACES := {
	"argue": ["quarrel_a", "quarrel_a2", "quarrel_b", "quarrel_b2", "argue_strong"],
	"explain": ["explain_a", "explain_b", "teach", "man_talking_chroma", "girl_dance_flowers"],
	"beat": ["story_11", "story_12", "story_13", "story_14", "story_15",
		"story_16", "story_17", "story_18", "story_19", "story_20",
		"person_stretch_beach", "yoga_stretch_neck"],
	"point": ["point_a", "point_b"],
	"listen": ["stand_look", "idle_shift", "idle_calm", "idle_long", "idle_short", "tibetan_bowl_meditation"],
}

## TAKES LONG ENOUGH FOR ANY LINE, used only when a line's own pace has nothing
## that can cover it.
##
## Measured: the `point` pool is two 3.2 s takes and the story beats are
## 2.7-3.8 s. A point line of 12-20 s therefore cannot be covered by its own
## pace even at the 0.55 speed clamp, so the body would run out of take and hold
## a still pose for the remaining 10+ s — the exact "frozen mid-sentence" defect
## the captures were brought in to remove.
##
## SPLIT BY REGISTER, because the first version was one flat list and the
## selector's "closest to 1.0x" rule then handed `argue_strong` — a take of large
## angry two-handed swings — to an 8 s "shrug" line, purely because 9.6 s sits
## closest to 8 s. Tone is not a duration question. So an angry line falls back
## to angry takes and everything else falls back to calm general conversation.
const BVH_FALLBACK_CALM := ["explain_a", "explain_b", "teach", "man_talking_chroma"]
const BVH_FALLBACK_ANGRY := ["quarrel_a", "quarrel_b", "quarrel_a2", "quarrel_b2", "argue_strong"]
const BVH_DIR := "res://assets/anim/bvh/"

## Which pace a line calls for. Same substring rules as GESTURE_RULES above,
## reused rather than duplicated so the two cannot drift apart: the gesture name
## the procedural path would have played already encodes the emotional register.
const PACE_OF_GESTURE := {
	"emphasize": "argue", "dismiss": "argue", "nervous": "argue",
	"explain": "explain", "count": "explain", "sweep": "explain",
	"think": "beat", "nod": "beat", "shrug": "beat",
	"point": "point", "beckon": "point",
	"wave": "beat",
}

var player: Player
var hud: Hud
var rig: Node3D                # the player's rig
var camera: Camera3D
var world: Node3D

# --- cutscene face fill -----------------------------------------------------
# Every rig carries a chest-height OmniLight (Rig._add_fill_light) that keeps the
# hero from reading as a silhouette in gameplay. It is not enough for a cutscene:
# the lamp sits at 62% of the body height, so the light it throws lands on the
# torso, and when the shot camera stands farther than 1.6x its range the lamp
# switches itself off entirely (Rig.place_fill_light). The result is the defect
# the footage shows - the subject's face stays in shadow while his chest is lit.
#
# This is a second, scene-only lamp. It lives on the lens, points at the FACE of
# whoever the current shot is about, and is faded in over a few frames so it does
# not pop when a conversation starts. It is deliberately weak and shadowless: a
# bounce light, not a second key.
## Chosen by rendering a sweep, measured on the LOWER face (mouth and chin) rather
## than the whole head, because the whole-head average cannot tell "the forehead
## is lit and the mouth is in shadow under the nose" from "the face is lit"
## (probe_face_fill_sweep.gd, m01 ots single, box 92x71 px at 1600x900):
##
##   energy  lift | lower face  upper face  whole frame
##   0.00    0.30 | 0.1002      0.1798      0.3244   <- no lamp: mouth is the
##                                                     darkest part of the face
##   0.55    0.30 | 0.1919 (+91%)  0.1704    0.3265
##   0.80    0.30 | 0.2243 (+124%) 0.1791    0.3274
##   1.10    0.30 | 0.2582 (+158%) 0.1842    0.3281
##   0.80    0.12 | 0.2394 (+139%) 0.1686    0.3274
##   1.10    0.12 | 0.2694 (+169%) 0.1958    0.3278   <- shipped
##   1.40    0.12 | 0.2946 (+194%) 0.1980    0.3287
##
## 1.10 at a 0.12 m lift is where the mouth is as legible as the rest of the face
## while the skin still has shape; at 1.40 the cheek flattens and the face reads as
## something a lamp is pointed at. The whole frame moves by 0.003, i.e. the street
## is untouched. Lowering the lamp from 0.30 to 0.12 is what reaches the mouth: it
## gets under the brow and the nose instead of lighting the forehead from above.
##
## It was briefly lowered to 0.62 and then 0.40 on the strength of a captured take
## in which JOYCE's face measured a p50 of 238/255 — "the white blouse blows out
## under the lamp". That number was a SAMPLING ERROR, not an exposure: the box was
## anchored on a fraction of the head bone height, and on the tall rigs the head
## bone is the EYE LINE, not the crown (probe_head_mouth.gd: jaw hinge sits +0.009
## to +0.046 m ABOVE it), so a "below the head" box landed on her collar. Anchored
## on the projected jaw hinge instead, the same capture measures her face at
## 108.5/255 (tools/gifenc/face_exposure.js). Nothing was ever blown out, and the
## sweep above was never contradicted — the lowering was chasing a bad number, so
## the demonstrated value stands.
const FILL_ENERGY := 1.10
const FILL_RANGE := 6.0
const FILL_ANGLE := 35.0          # degrees; wide enough to cover a head and shoulders
const FILL_ATTENUATION := 1.2
## How far above the mouth the lamp sits, before the stand-off along the lens.
const FILL_LIFT := 0.12
## How fast the lamp fades in/out (e-folding rate, see Humanoid.ease_w).
const FILL_FADE := 2.6
var _fill: SpotLight3D
var _fill_w := 0.0
## Second lamp for the OTHER body in a two-shot. The face lamp lights the subject
## of the shot; in an over-the-shoulder or a reaction the other person is still
## in the picture, close to the lens, and nothing was aiming light at them, so
## they rendered as an unlit mass across a third of the frame. This is a weaker
## version of the same rule, on the same fade, so the two people in a conversation
## have comparable exposure instead of one correctly lit subject and one silhouette.
##
## ONE LAMP PER BODY, not one lamp. Thirteen missions name two or more scene
## partners and they all stand in shot together, so a single supporting lamp lit
## exactly one of them and left the other two as unlit silhouettes — measured on
## m01, where 达斯汀 / 卢卡斯 / 威尔 stand in the same wide and only whichever of
## them was `other_rig` received light. `_fills` is a small fixed pool; `_fill2`
## stays as an alias for the first one so the probes that read it keep working.
var _fill2: SpotLight3D
var _fill2_w := 0.0
var _fills: Array = []
var _fills_w: Array = []
## Hero + three partners is the widest cast any mission has, and the pool never
## needs to be larger than "everyone who is not the subject".
const FILL_SLOTS := 4
## The second body is a supporting presence, not the subject, so it gets a
## fraction of the key. Chosen against the subject's own box in the same frame:
## at parity the near body competes with the face the scene is about.
const FILL2_ENERGY := 0.55
const FILL2_RANGE := 4.5
## Master switch for the scene face lamp. It exists because the lamp is a light
## added on top of a scene that already has a sun, and anything that adds light
## has to be A/B-able against the frame without it — a probe that merely zeroes
## `light_energy` is re-lit by the next frame's placement. Also the hook a
## quality tier would use if this ever needed to go away on weak hardware.
var face_fill := true
## Probe hooks: `fill_energy_override` (-1 = off) and `fill_lift_override` let a
## sweep render the real placement rule at several settings. Normal play leaves
## them at these values and uses the constants above.
var fill_energy_override := -1.0
var fill_lift_override := -1.0

var talking := {}              # {"hero": bool, "other": bool}
var active := false
## The rig of whoever is speaking the CURRENT line besides the hero. Everything
## in this file — the over-the-shoulder geometry, the face lamp, the listener
## lamp, the anchor, the reaction subject — is written against this one variable,
## which is why it stays a single node rather than becoming an array: the shot is
## always about exactly one scene partner, and that partner is the one talking.
##
## What CANNOT be single is the CAST. Thirteen missions name two or more
## non-hero speakers (m01 has 达斯汀, 卢卡斯 and 威尔), and the original
## `_spawn_listener` materialised only the first name in the script. Every later
## speaker's line was then mouthed by the wrong body, and the shot cut to a
## person whose face was not the one in the words. `cast` maps speaker name ->
## rig for every person the script names, all spawned at once so no line has to
## wait for a rig to appear mid-scene.
var cast := {}
var other_rig: Node3D
## The partner in the PREVIOUS line, so a change of scene partner can be detected
## and cut on. Kept separate from `_speaker`, which only tracks hero vs other: two
## different listeners both read as "other" there, and consecutive lines from
## 达斯汀 then 卢卡斯 would have been treated as the same shot.
var _partner: Node3D
## True when nobody but the hero speaks (or nobody speaks at all) — a body in a
## ditch, a bike in a gully. Measured over all 42 scenes: 3 are solo as 麦克, 13
## as 霍普, 4 as 十一.
##
## The test used to be `speaker count <= 1`, which is not the same thing: a scene
## whose only voice is 霍普 while the player is 麦克 has one speaker and no hero
## line, so it was treated as solo, no listener was spawned, and nobody on screen
## moved their mouth for a line that is plainly in the script.
var solo := false
var _lines: Array = []
var _index := 0
var _timer := 0.0
var _line_time := 2.0
var _shot_time := 0.0
## Cut the solo shot into place on its first frame instead of flying the lens in
## from the gameplay arm. The arm sits behind the hero, so lerping in from there
## opened every solo scene on the back of his head.
var _shot_first := true
var _fov_tween: Tween
## Shot plan for the scene. A conversation covered with ONE framing for its
## whole length reads as a screenshot with subtitles: nothing tells the player
## where to look, and a six-line scene is six identical pictures. The plan is
## three shots, the way a scene is actually covered:
##   wide     — open on the pair inside the place it happens, so the setting
##              registers before anyone speaks
##   ots      — over-the-shoulder singles, the workhorse, one per speaker
##   reaction — a tight single on the LISTENER while the other talks; this is
##              the shot that makes a silence feel like a reply
var _shot_kind := "wide"
## The solo-scene ladder, kept separate from `_shot_kind`. The pair vocabulary is
## wide / ots / reaction; a solo scene has nobody to react to, so its ladder is
## wide / ots / close. Sharing one variable meant `_show_line` wrote "ots" over
## the solo value (and vice versa) and the first line of every solo scene after a
## conversation inherited the wrong framing.
var _solo_kind := ""
## Snap the lens on the frame a shot changes to; ease on every other frame.
var _cut := true
## The framing chosen on the cut frame, held for the life of the shot.
##
## Re-solving the position every frame let `_clear_of_walls` return a DIFFERENT
## answer two frames apart: the cut frame snapped to the first clear bearing
## around the speaker (a swing of up to 2.7 rad), then the next frame's ray, cast
## from that new position, no longer hit the wall and returned the un-swung
## framing 5.1 m away — so the lens slid there in a single frame. Measured as a
## 2.652 m step with `_cut` already false (probe_reaction_jump.gd, frame 199 of a
## reaction shot). A shot is a locked-off camera; cut time is when it decides
## where it stands.
var _shot_anchor := Vector3.ZERO
## Who is speaking in the current shot, so a speaker swap can CUT.
var _speaker := ""
var _line_count := 0
## Cached handle to Combat, resolved lazily: Director is constructed before Combat
## exists, so it cannot be wired up front.
var _combat: Node
## 0 at the first line, 1 at the last: drives a slow push-in, so the frame
## tightens as the scene gets more serious even when the geometry is unchanged.
var _push := 0.0


func run_scene(m: Dictionary, player_rig: Node3D) -> void:
	if active:
		return
	rig = player_rig
	var scene_lines: Array = m.get("scene", [])
	if scene_lines.is_empty():
		# finish() early-returns when `active` is false, so calling it here would
		# never emit scene_finished — main would keep the mission in `_pending`
		# forever and that errand could never be completed. Emit directly.
		scene_finished.emit()
		return

	active = true
	# Bring the face lamp up from wherever the previous scene left it. Created here
	# (not in _ready) because the director is constructed before the camera is
	# wired in, and the lamp parents to the lens.
	_ensure_fill()
	# Lower the weapon before anything else in the scene.
	#
	# `combat.gd` skips its whole update while `director.active`, which already
	# hides the gun and clears `hold_on` — but that happens one frame LATER, and
	# `hold_on` was still true from the previous frame when the scene opened. The
	# captured take shows the consequence plainly: the hero walks up to his scene
	# partner with a pistol levelled at her chest, and the barrel ends up embedded
	# in her shoulder on the first shot. A conversation starts with empty hands.
	if rig:
		rig.hold_on = false
		rig.hold_r = Vector3.ZERO
		rig.hold_l = Vector3.ZERO
		rig.hold_roll = Vector3.ZERO
	# The weapon MESH lives on Combat, not on Player, so it is reached through the
	# tree. `set_shown(false)` is what actually hides it; clearing the hold points
	# alone only stops the IK from reaching for it.
	for n in get_tree().get_nodes_in_group("combat"):
		var w = n.get("weapon")
		if w != null and w.has_method("set_shown"):
			w.set_shown(false)
	if _combat == null:
		for n in get_tree().get_root().find_children("*", "", true, false):
			if n.get("weapon") != null and n.has_method("update"):
				_combat = n
				break
	if _combat != null:
		var w2 = _combat.get("weapon")
		if w2 != null and w2.has_method("set_shown"):
			w2.set_shown(false)
	_lines = scene_lines
	_line_count = scene_lines.size()
	_index = 0
	_shot_time = 0.0
	_shot_first = true
	_cut = true
	_shot_kind = "wide"
	_solo_kind = ""
	_shot_anchor = Vector3.ZERO
	_speaker = ""
	_partner = null
	talking = {"hero": false, "other": false}
	solo = not _scene_has_listener()
	other_rig = null
	cast = {}
	if not solo:
		# The hero turns to the person they are about to talk to. Standing with
		# your back to your scene partner because that is where you happened to be
		# facing when you walked up reads as broken.
		var to_marker := _marker_pos(m) - player.global_position
		to_marker.y = 0.0
		if to_marker.length() > 0.5 and rig:
			rig.rotation.y = atan2(to_marker.x, to_marker.z)
		var to_player := player.global_position - _marker_pos(m)
		to_player.y = 0.0
		if to_player.length() < 0.4:
			to_player = Vector3(0, 0, 1)
		to_player = to_player.normalized()
		# Spawn the whole cast, not just the first name in the script.
		#
		# The first speaker stands opposite the hero at SEPARATION, in the
		# over-the-shoulder geometry everything below is written for. Each
		# additional one is placed on a ring around that spot, fanned to alternating
		# sides, so a third body cannot land inside the first two: the fans are
		# 0, +0.62, -0.62 rad at the same radius, which at 1.9 m is 1.1 m of arc —
		# more than the 0.4 m capsule, so the group reads as people standing around
		# one spot rather than as a pile.
		#
		# They are all spawned up front rather than on demand because a rig that
		# appears between two lines is a visible pop, and `Rig.build` loads and
		# maps a skeleton — far too slow for the frame a line begins.
		var who_all := _speakers()
		if not who_all.is_empty():
			# Every speaker stands at CONVERSATIONAL distance from the HERO, fanned
			# around the bearing they are being talked to from. The first attempt put
			# the later ones on a ring around the FIRST speaker's spot instead, and
			# measured them 3.19 m from the hero (probe_cast.gd) — across the room
			# from the person they are supposed to be talking to, which makes the
			# over-the-shoulder geometry stretch and the group read as a queue.
			#
			# The fan is small on purpose. At +/-0.34 rad (19 deg) two people 1.9 m
			# from one point are 1.28 m apart; at +/-0.62 (36 deg) it is 2.25 m, which
			# is already a loose semicircle rather than a conversation. Three or more
			# get the wider fan because there is nowhere else to put them.
			var hub := -to_player
			var spread: Array = [0.0]
			match who_all.size():
				2: spread = [-0.22, 0.22]
				3: spread = [0.0, -0.62, 0.62]
				_: spread = [0.0, -0.62, 0.62, -1.05, 1.05]
			var bodies := _assign_bodies(who_all, String(player.rig.rig_id))
			for i in who_all.size():
				var w := String(who_all[i])
				var a: float = float(spread[mini(i, spread.size() - 1)])
				var dir := hub.rotated(Vector3.UP, a)
				# `_free_spot` walks the bearing round until it finds a spot with a
				# clear line to the hero's chest, so each one is separately tested
				# against buildings. It is called from the HERO for every speaker, so
				# the results cannot collapse onto one point the way two calls from the
				# same speaker's spot would.
				var p := _free_spot(player.global_position, dir, SEPARATION)
				cast[w] = _spawn_listener(p, w, String(bodies.get(w, "")))
			other_rig = cast[String(who_all[0])]

	_lock_camera(true)
	_tween_fov(CONVERSATION_FOV if not solo else 52.0, 0.8)
	hud.set_objective(String(m.get("title", "")), "对话中…" if not solo else "查看中…")
	_show_line()


func _marker_pos(m: Dictionary) -> Vector3:
	var mk: Dictionary = m.get("marker", {})
	return Vector3(float(mk.get("x", 0)), 0, float(mk.get("z", 0)))


## Create the scene-only face lamp once, on the lens. See the constants at the
## top for why the per-rig chest fill cannot do this job.
func _ensure_fill() -> void:
	if _fill != null and is_instance_valid(_fill):
		return
	_fill = _make_lamp("CutsceneFaceFill", FILL_RANGE)
	_fill2 = _make_lamp("CutsceneBodyFill", FILL2_RANGE)
	_fills = [_fill2]
	_fills_w = [0.0]
	# Lamps 2..FILL_SLOTS exist for the second, third and fourth person in a group
	# scene. They cost nothing while faded out (`visible = false`) and are built
	# once, because creating a light mid-scene makes the renderer rebuild its
	# light list on that frame.
	for i in range(1, FILL_SLOTS):
		var extra := _make_lamp("CutsceneBodyFill%d" % (i + 1), FILL2_RANGE)
		_fills.append(extra)
		_fills_w.append(0.0)


## One lamp, configured. Both the subject lamp and the supporting-body lamp are
## the same instrument at different strengths, so they are built by the same code:
## shadowless, low specular, no volumetric contribution, parented to the lens.
func _make_lamp(lamp_name: String, reach: float) -> SpotLight3D:
	var lamp := SpotLight3D.new()
	lamp.name = lamp_name
	lamp.light_energy = 0.0
	lamp.light_color = Color(1.0, 0.98, 0.94)
	lamp.spot_range = reach
	lamp.spot_angle = FILL_ANGLE
	lamp.spot_attenuation = FILL_ATTENUATION
	# No shadows: a shadow-casting fill is a key light, and a second key is what
	# makes a cutscene look like it was lit by a flashgun.
	lamp.shadow_enabled = false
	# Take the specular edge off. A broad highlight across a forehead or a nose
	# is the one cue that reads as "a lamp was added" rather than as bounce.
	lamp.light_specular = 0.2
	lamp.light_volumetric_fog_energy = 0.0
	lamp.visible = false
	# Parent to the LENS, not the world: every consumer of this light is the
	# cutscene camera, and the node then cannot outlive the shot that owns it.
	var host: Node = camera if camera != null else world
	if host == null:
		host = self
	host.add_child(lamp)
	return lamp


## The point the lamp should actually light: the speaker's MOUTH, in world space.
##
## `Rig.head_position()` is where the head BONE sits, and that is not the face.
## Measured over the four shipped rigs (probe_face_frame.gd):
##
##   rig     head bone y  crown above head  mouth (jaw hinge) below head
##   mike    1.450        0.000              0.145
##   hopper  1.639        0.225              0.029 ABOVE
##   eleven  1.647        0.193              0.009 ABOVE
##   carla   1.519        0.212              0.045 ABOVE
##
## So Mike's head bone is the crown and the scans' is the eye line. A constant
## "head minus a bit" aims at the brow on one and at the neck on another. The jaw
## hinge is the one anchor that lands at the mouth on all four, and its GLOBAL
## POSE is used rather than its rest position so a head turned by a mocap clip
## carries the lamp with it.
func _face_point(r: Node3D) -> Vector3:
	if r == null:
		return Vector3.ZERO
	var rig := r as Rig
	var head: Vector3 = rig.call("head_position")
	if rig != null and rig.skel != null:
		var ji := int(rig.call("bone_index", "jaw"))
		if ji >= 0:
			var jaw: Vector3 = rig.skel.global_transform * rig.skel.get_bone_global_pose(ji).origin
			# A little forward of the hinge, so the hot spot is the lips rather than
			# the cheekbone. Every rig's face is its local +Z.
			var fwd: Vector3 = r.global_transform.basis.z.normalized()
			return jaw + fwd * 0.045
	return head + Vector3(0.0, -0.06, 0.0)
##
## `focus` is whichever point the current shot is looking at (the speaker's face
## in an over-the-shoulder or reaction single, the pair's midpoint in the wide,
## the hero's chin in a solo scene), so one rule serves every shot kind without
## the director having to tell the lamp which kind of shot is up.
##
## The stand-off is 1.1 m from the face, or half the lens-to-face distance when
## the lens is closer than that — close enough that the lamp is inside the shot
## and its falloff across the head is gentle, far enough that it is never inside
## the subject's own body.
func _place_face_fill(focus: Vector3, dt: float) -> void:
	if camera == null:
		return
	_ensure_fill()
	if _fill == null:
		return
	if not face_fill:
		_tick_fill(dt, 0.0)
		_tick_fill2(dt, 0.0)
		return
	_place_lamp(_fill, focus, dt, FILL_LIFT if fill_lift_override < 0.0 else fill_lift_override)
	_tick_fill(dt, 1.0)


## Put one lamp between `focus` and the lens, at a stand-off that keeps it inside
## the shot without entering the subject's body.
func _place_lamp(lamp: SpotLight3D, focus: Vector3, _dt: float, lift: float) -> void:
	if lamp == null or not is_instance_valid(lamp):
		return
	var to_cam: Vector3 = camera.global_position - focus
	var d := to_cam.length()
	if d < 0.4:
		to_cam = Vector3(0, 0, 1)
		d = 0.4
	to_cam /= d
	var stand := minf(1.10, d * 0.55)
	lamp.global_position = focus + to_cam * stand + Vector3(0.0, lift, 0.0)
	# Aim at the mouth itself. It used to aim 4 cm below it, which on a subject
	# whose face is only ~70 px tall pushed the cone's centre onto the chin.
	if lamp.global_position.distance_to(focus) > 0.05:
		lamp.look_at(focus, Vector3.UP)


## Aim the supporting-body lamp at the OTHER person in a two-shot, or fade it out
## when there is nobody else (solo scene) or the shot has nobody else in frame.
##
## `other` is the rig that is NOT the subject of this shot. It is lit from the
## lens side like the subject, but weaker: the face that carries the scene stays
## the brightest thing in the frame.
func _place_other_fill(other: Node3D, dt: float) -> void:
	_place_support_fills(other, dt)


## Light every body in the frame that is NOT the subject.
##
## The single supporting lamp was written for two-handers and 39 of the 42 scenes
## are two-handers, but thirteen of them name two or more non-hero speakers and
## cast all of them at once (`cast`), and the group stands together. With one lamp
## the render showed 达斯汀 lit and 卢卡斯 / 威尔 as black silhouettes in the same
## wide — measured on m01, shots/cast/02. One lamp per extra body, nearest to the
## lens first: support order matters when the pool runs short, and the body closest
## to the lens is the one the eye notices is unlit.
##
## `subject` is the face `_place_face_fill` is already lighting. Anything behind
## the lens or outside the frustum is faded out rather than illuminated: a lamp
## aimed at an off-screen body still throws light onto whatever IS on screen, from
## a source the viewer cannot see.
func _place_support_fills(subject: Node3D, dt: float) -> void:
	_ensure_fill()
	if _fills.is_empty():
		return
	var wants: Array = []
	if face_fill and camera != null:
		var everyone: Array = [rig]
		for w in cast:
			everyone.append(cast[w])
		for r in everyone:
			if r == null or not is_instance_valid(r) or r == subject:
				continue
			var p := _face_point(r)
			if camera.is_position_behind(p) or not camera.is_position_in_frustum(p):
				continue
			wants.append({"p": p, "d": camera.global_position.distance_to(p)})
		wants.sort_custom(func(a, b): return float(a["d"]) < float(b["d"]))
	for i in _fills.size():
		if i >= wants.size():
			_tick_slot(i, dt, 0.0)
			continue
		_place_lamp(_fills[i], Vector3(wants[i]["p"]), dt, FILL_LIFT * 0.5)
		_tick_slot(i, dt, 1.0)


## Exposure compensation for both lamps.
##
## `light_energy` is a WORLD-space quantity, but what the player sees is that
## energy multiplied by the tone mapper's exposure, and the night path raises it
## from 0.66 to 1.45 (main.gd `_setup_environment` / `_toggle_night`). The same
## lamp therefore lands ~2.2x brighter after dark. Measured on m01's night
## reaction frame: with the lamps on, the in-frame face reached p99 254/255 and
## 4.1% of its pixels were clipped, while the daylight frame at identical energy
## did not clip at all (probe_night_two_shot.gd). Scaling the lamps by the
## inverse of the exposure keeps a face reading the same at either hour.
## The day baseline is read from main.gd's own constant rather than guessed.
const DAY_EXPOSURE := 0.66


func _exposure_scale() -> float:
	if world == null:
		return 1.0
	var w3: World3D = world.get_world_3d()
	if w3 == null or w3.environment == null:
		return 1.0
	var e := maxf(w3.environment.tonemap_exposure, 0.05)
	return clampf(DAY_EXPOSURE / e, 0.25, 1.0)


## Fade the lamp's weight toward `target` and apply it. Kept separate from the
## placement so the fade-out still runs on the frames after `active` goes false,
## when no shot is being solved any more.
func _tick_fill(dt: float, target: float) -> void:
	if _fill == null or not is_instance_valid(_fill):
		return
	_fill_w = lerpf(_fill_w, target, Humanoid.ease_w(dt, FILL_FADE))
	if _fill_w < 0.01:
		_fill_w = 0.0
		_fill.light_energy = 0.0
		_fill.visible = false
		return
	_fill.visible = true
	var e := FILL_ENERGY if fill_energy_override < 0.0 else fill_energy_override
	_fill.light_energy = e * _fill_w * _exposure_scale()


## Same fade for the supporting-body lamp, at its own, weaker energy.
## Fade one slot of the supporting pool. Slot 0 is `_fill2`, so `_fill2_w` mirrors
## it and probes that read the old fields still see the truth.
func _tick_slot(i: int, dt: float, target: float) -> void:
	if i < 0 or i >= _fills.size():
		return
	var lamp: SpotLight3D = _fills[i]
	if lamp == null or not is_instance_valid(lamp):
		return
	var w := float(_fills_w[i])
	w = lerpf(w, target, Humanoid.ease_w(dt, FILL_FADE))
	if w < 0.01:
		w = 0.0
		lamp.light_energy = 0.0
		lamp.visible = false
	else:
		lamp.visible = true
		var e := FILL2_ENERGY if fill_energy_override < 0.0 else fill_energy_override * 0.5
		lamp.light_energy = e * w * _exposure_scale()
	_fills_w[i] = w
	if i == 0:
		_fill2_w = w


## Fade the whole pool out. Used by the paths that used to call `_tick_fill2(dt, 0)`
## to say "nobody else is in this shot".
func _tick_fill2(dt: float, target: float) -> void:
	_ensure_fill()
	for i in _fills.size():
		_tick_slot(i, dt, target)


## Put the listener `dist` away from the hero along `dir`, but never inside a
## wall. Standing 1.9 m behind the player works on open ground and fails whenever
## the player approached a marker with their back to a building: the listener
## spawned in the brickwork and the conversation was with a torso sticking out of
## a wall. Try the intended bearing first, then sweep around it, then shrink the
## distance.
func _free_spot(from: Vector3, dir: Vector3, dist: float) -> Vector3:
	var base := dir
	base.y = 0.0
	if base.length() < 0.001:
		base = Vector3(0, 0, 1)
	base = base.normalized()
	var space: Node3D = world
	for step in [0.0, 0.35, -0.35, 0.8, -0.8, 1.4, -1.4, 2.2, -2.2, PI]:
		for shrink in [1.0, 0.82, 0.64]:
			var a: float = float(step)
			var d: float = float(shrink) * dist
			var d2 := base.rotated(Vector3.UP, a)
			var p := from + d2 * d
			p.y = 0.05
			if space == null:
				return p
			var q := PhysicsRayQueryParameters3D.create(from + Vector3(0, 1.1, 0),
				p + Vector3(0, 1.1, 0), 0b0001)
			var hit := space.get_world_3d().direct_space_state.intersect_ray(q)
			if hit.is_empty():
				return p
	return from + base * dist


## Does anyone other than the hero speak? That is the only question that decides
## whether a body has to be present, and it is NOT the same as "how many voices
## are there": a scene whose only voice is 霍普 while the player is 麦克 has one
## speaker and still needs 霍普 standing there. Counting speakers treated it as
## solo, spawned nobody, and a line that is plainly in the script came out with
## no one on screen moving their mouth.
func _scene_has_listener() -> bool:
	var hero := _hero_name()
	for l in _lines:
		var w := String(l.get("who", ""))
		if w != "" and w != hero:
			return true
	return false


## Every distinct non-hero speaker in this scene, in script order.
func _speakers() -> Array:
	var hero := _hero_name()
	var out: Array = []
	for l in _lines:
		var w := String((l as Dictionary).get("who", ""))
		if w != "" and w != hero and not out.has(w):
			out.append(w)
	return out


## Rig model for a display name. Several characters share a body: 乔伊斯 and
## 南希 are both cast on eleven, 威尔 on mike. Unknown names fall back to carla
## rather than to a hero's own model — a scene partner that is visibly the hero
## duplicated is worse than a generic extra.
static func _rig_for(who: String) -> String:
	match who:
		"霍普": return "hopper"
		"十一": return "eleven"
		"麦克": return "mike"
		"乔伊斯", "南希": return "eleven"
		"威尔": return "mike"
	return "carla"


## Resolve the actual body each speaker gets, so no two people in one scene are
## the same mesh.
##
## The name table above maps fourteen names onto four models, and taking it
## literally produced two visible absurdities in m01's first render
## (`shots/cast/sheet.jpg`): 达斯汀 and 卢卡斯 both defaulted to carla and stood
## shoulder to shoulder as identical twins, and 威尔 was mapped to mike — the
## HERO's own model — so the shot had the protagonist talking to himself.
##
## The rule is: the preferred model if it is free, otherwise the first free model
## of the SAME SEX, and only then any free model. Same-sex matters because the
## two shipped female scans (carla, eleven) look nothing like the two male ones:
## the first version of this only avoided duplicates, so 威尔 — a boy — fell back
## to eleven and the render showed a girl speaking his lines.
##
## Four models cover the worst case (a hero plus three speakers) exactly, and the
## same-sex pass can still fail, so the last resort is any free body: two people
## sharing a mesh is a cosmetic problem, two people sharing a mesh with the hero
## standing between them is a scene that cannot be read.
static func _assign_bodies(names: Array, hero_id: String) -> Dictionary:
	const ALL := ["carla", "hopper", "eleven", "mike"]
	const MALE := ["mike", "hopper"]
	# The hero's own body is never available to a scene partner: 威尔 is mapped to
	# mike by `_rig_for`, and the first render of m01 had the protagonist talking
	# to himself.
	#
	# Sex has to be honoured too. A name with no entry in `_rig_for` defaults to
	# carla, who is a woman in a pantsuit — and 达斯汀 and 卢卡斯 are boys. The first
	# render cast a grown woman as Dustin and put a boy's line in her mouth.
	const IS_MALE := {
		"麦克": true, "霍普": true, "威尔": true, "达斯汀": true, "卢卡斯": true,
		"乔纳森": true, "布伦纳": true, "史蒂夫": true, "州警": true, "霍兰德": true,
		"十一": false, "乔伊斯": false, "南希": false,
	}
	var used := {hero_id: true}
	var out := {}
	for n in names:
		var w := String(n)
		var want := _rig_for(w)
		var male: bool = bool(IS_MALE.get(w, MALE.has(want)))
		if used.has(want) or MALE.has(want) != male:
			# Three passes, in order of what the viewer notices:
			#   1. a free body of the right sex
			#   2. a DUPLICATE of a body of the right sex
			#   3. a free body of the wrong sex
			#   4. a duplicate of anything
			# Pass 2 ahead of pass 3 is deliberate: m01 names three boys and the
			# project ships two male models, so one of them must double. Two people
			# in the same jacket reads as a low-poly town; a boy's lines coming out of
			# a woman reads as a casting bug. Note this is a CONTENT gap, not a code
			# one — `assets/people/custom/<id>.glb` overrides any of these, and the
			# user is supplying real character models last.
			var pick := ""
			for m in ALL:
				if not used.has(String(m)) and MALE.has(String(m)) == male:
					pick = String(m)
					break
			if pick == "":
				for m in ALL:
					if MALE.has(String(m)) == male and String(m) != hero_id:
						pick = String(m)
						break
			if pick == "":
				for m in ALL:
					if not used.has(String(m)):
						pick = String(m)
						break
			if pick == "":
				for m in ALL:
					if String(m) != hero_id:
						pick = String(m)
						break
			want = pick
		used[want] = true
		out[w] = want
	return out


## A small, stable size variation for a scene partner, so two people sharing a
## body do not read as literal clones. Derived from the name, so the same speaker
## is the same size every time the scene is played.
static func _body_variation(who: String) -> float:
	var h := 0
	for i in who.length():
		h = (h * 31 + who.unicode_at(i)) % 1000
	return 0.94 + float(h % 11) * 0.012


## Per-character colour, applied over the shared mesh.
##
## Size alone does not separate two people wearing the same jacket. The shipped
## library has four bodies and the show names fourteen people, so duplicates are
## unavoidable — but a duplicate in a different shirt, at a different height, in
## a different hair tone reads as "another kid", and that is all a background
## character needs. Derived from the name, so a character looks the same in every
## scene they appear in.
##
## The tint is a multiply, not a replace: it keeps the model's own shading and
## texture detail, so the result does not look like a flat-shaded toy. Values
## stay near 1.0 on the green channel (skin reads worst when green is pushed)
## and swing widest on red and blue, which is where clothing and hair separate.
static func _body_tint(who: String) -> Color:
	# A PALETTE, not a random multiplier. The first version derived three floats
	# in 0.78..1.18 and produced (0.952, 0.948, 0.846) for 达斯汀 — a 5% shift,
	# which is invisible on a textured model: the contact sheet was unchanged.
	# Clothing is what separates two people at cutscene distance, so the tints are
	# a set of plausible garment colours at full strength, each one clearly its own
	# colour rather than a nudge.
	const PALETTE := [
		Color(1.00, 1.00, 1.00),   # as shipped
		Color(0.72, 0.86, 1.08),   # blue denim
		Color(1.10, 0.86, 0.66),   # tan / khaki
		Color(0.66, 0.94, 0.74),   # green
		Color(1.12, 0.74, 0.78),   # red
		Color(0.88, 0.80, 1.10),   # purple
		Color(1.14, 1.06, 0.66),   # yellow
		Color(0.74, 0.76, 0.82),   # charcoal
	]
	var h := 0
	for i in who.length():
		h = (h * 37 + who.unicode_at(i) * 7) % 4096
	var c: Color = PALETTE[h % PALETTE.size()]
	# Half strength in the final mix. At full strength the mint and tan entries read
	# as a COSTUME rather than as clothing: the captured m02 wide showed 乔伊斯 in a
	# flat pale-green suit that no Hawkins resident wears, and a store-bought
	# palette applied at 100% is exactly the "different shirt" the note above asked
	# for and the "power ranger" it did not. Half of a garment colour still
	# separates two bodies on the same mesh — a 19-25% channel shift on cloth — and
	# leaves skin and hair close to the scan they came from.
	return Color(1.0, 1.0, 1.0).lerp(c, 0.55)


func _spawn_listener(pos: Vector3, who: String, body := "") -> Node3D:
	var r := Rig.new()
	r.build(_rig_for(who) if body == "" else body)
	# Add to the tree before positioning: global_transform is meaningless on an
	# orphan node and Godot logs an error for every frame it stays that way.
	world.add_child(r)
	r.global_position = pos
	# face the player
	var look := player.global_position - pos
	r.rotation.y = atan2(look.x, look.z)
	# Non-uniform scale, not a uniform one: a taller clone is a taller person, and
	# it is the cheapest honest way to make two boys on the same mesh read as two
	# people when the model library only ships two male bodies. The y scale widens
	# the range more than x/z, and keeping the feet on the ground is a matter of
	# scaling about the origin — which these rigs do, since their hips are above
	# the node origin.
	var v := _body_variation(who)
	r.scale = Vector3(v * 0.98, v, v * 0.98)
	_tint(r, who)
	r.play_gesture(voice_of(who))
	return r


## Multiply a rig's surface materials by its character tint.
##
## Every mesh instance under the model gets a DUPLICATED material — the materials
## are shared resources, so writing albedo directly on them would recolour every
## other person using the same body, which is the exact problem this is meant to
## solve.
func _tint(r: Node3D, who: String) -> void:
	var tint := _body_tint(who)
	if tint.is_equal_approx(Color.WHITE):
		return
	var stack: Array = [r]
	while not stack.is_empty():
		var n: Node = stack.pop_back()
		if n is MeshInstance3D:
			var mi: MeshInstance3D = n
			if mi.mesh != null:
				for si in mi.mesh.get_surface_count():
					var src := mi.mesh.surface_get_material(si)
					if src == null or not (src is StandardMaterial3D):
						continue
					# `mesh.surface_set_material` writes the MESH's material slot and
					# the mesh is the shared imported resource, so that would recolour
					# everyone on this body. `material_override` is per-instance and wins
					# over the slot, which is what is needed here. One override covers
					# ALL surfaces of this instance, so the loop breaks after the first
					# StandardMaterial3D — mixing a per-surface override with the slot's
					# own material on the remaining surfaces would look half-tinted.
					var dup: StandardMaterial3D = (src as StandardMaterial3D).duplicate()
					dup.albedo_color = Color(dup.albedo_color.r * tint.r,
						dup.albedo_color.g * tint.g, dup.albedo_color.b * tint.b,
						dup.albedo_color.a)
					mi.material_override = dup
					break
		for c in n.get_children():
			stack.append(c)


func _hero_name() -> String:
	var id := String(player.rig.rig_id)
	match id:
		"mike": return "麦克"
		"hopper": return "霍普"
		"eleven": return "十一"
	return "麦克"


## Gesture style per speaker, same table as the browser build.
static func voice_of(name: String) -> String:
	match name:
		"麦克": return "explain"
		"霍普": return "command"
		"十一", "威尔": return "small"
		"乔伊斯", "南希": return "explain"
	return "explain"


## Pick the gesture for ONE LINE, from what the line actually says.
##
## A character used to keep a single style for an entire conversation: Hopper
## jabbed his way through every topic he ever discussed and Eleven made the same
## small-hand shape whether she was frightened or explaining a plan. The style is
## now read off the punctuation and vocabulary of the line itself, which is cheap,
## has no dependencies, and fixes the two things a viewer notices first — the same
## motion repeating, and a gesture that contradicts the words.
##
## Falls back to `base` (the speaker's own style) whenever the line gives no
## signal, so this enriches the performance without ever overriding a signature
## gesture with a guess.
const GESTURE_RULES := [
	# [substrings, gesture] — first match wins, so order matters.
	[["?", "？", "吗", "什么", "怎么", "为什么", "哪里", "谁", "是不是"], "shrug"],
	[["！", "!", "快", "马上", "立刻", "闭嘴", "滚", "不许", "危险", "跑"], "emphasize"],
	[["不", "别", "算了", "没用", "不行", "拒绝", "忘了"], "dismiss"],
	[["跟我", "过来", "听着", "记住", "你要", "你给我"], "beckon"],
	[["第一", "第二", "第三", "还有", "另外", "首先", "然后"], "count"],
	[["我们", "他们", "大家", "一起", "整个", "所有", "这一带"], "sweep"],
	[["害怕", "担心", "糟糕", "完了", "怎么办", "紧张", "小心"], "nervous"],
	[["想", "觉得", "或者", "也许", "可能", "应该", "大概"], "think"],
	[["看", "瞧", "那边", "这里", "那儿", "这儿"], "point"],
	[["好", "对", "没错", "是的", "当然", "知道"], "nod"],
	[["谢谢", "再见", "你好", "嘿", "喂"], "wave"],
]


static func gesture_for(who: String, text: String) -> String:
	for row in GESTURE_RULES:
		for needle in (row[0] as Array):
			if text.find(String(needle)) >= 0:
				return String(row[1])
	return voice_of(who)


## The capture a given speaker plays for this line.
##
## The choice is STABLE for a given (who, line index) rather than random: a rig
## that lands on a different file every frame would be restarted every frame,
## which is the same failure the early-out in `play_bvh` was added to fix. A
## hash of the speaker and the line number means each character keeps their own
## two or three go-to performances for a whole scene, so the scene reads as the
## same people talking rather than as a shuffle.
func bvh_clip_for(who: String, text: String, line_index: int, speaking: bool) -> String:
	var pace := "listen"
	if speaking:
		var g := gesture_for(who, text)
		pace = String(PACE_OF_GESTURE.get(g, "explain"))
	var pool: Array = BVH_PACES.get(pace, BVH_PACES["explain"])
	var h := absi((who + "|" + str(line_index)).hash())
	var base := String(pool[h % pool.size()])
	# `listen` between lines still wants a body that breathes, so the quiet
	# idles are mixed in rather than every listener getting the same take.
	return BVH_DIR + base + ".bvh"


## Start a capture on `r`, stretched to the line it has to cover.
##
## Two problems this solves, both measured:
##
##  1. A three-second take under a nine-second line gestures for three seconds
##    and then holds still, which is the exact defect the captures exist to fix.
##    So the take is chosen for FIT first: among the pool, prefer one at least
##    as long as the line, else the longest available, and only then stretch.
##  2. Even the best fit is stretched, because the takes are 2.7-30 s and lines
##    are 3-12 s. `set_bvh_speed_for` clamps, so a wild mismatch shows up as a
##    clamp rather than as slow-motion.
func _start_bvh_for(r: Node3D, who: String, text: String, speaking: bool, blend := 0.35) -> bool:
	if r == null or not is_instance_valid(r) or not r.has_method("play_bvh"):
		return false
	var want_seconds := _line_time
	if want_seconds <= 0.5:
		want_seconds = 4.0
	var pace := "listen"
	if speaking:
		pace = String(PACE_OF_GESTURE.get(gesture_for(who, text), "explain"))
	var pool: Array = BVH_PACES.get(pace, BVH_PACES["explain"])
	# Deterministic per (speaker, line): the same character keeps the same take
	# for the whole line, and a re-entry into the same line replays it.
	var h := absi((who + "|" + str(_index)).hash())
	var start := h % pool.size()

	var best := _best_fit(pool, start, want_seconds)
	if not _covers(best, want_seconds):
		# The pace's own takes are all too short: fall through to a long take in
		# the SAME register rather than freezing at the end of a 3 s beat.
		# `point` is the measured case — two 3.2 s takes, and the story beats are
		# 2.7-3.8 s, so any point line past ~6 s used to hold its last frame.
		var fb_pool: Array = BVH_FALLBACK_ANGRY if pace == "argue" else BVH_FALLBACK_CALM
		var fb := _best_fit(fb_pool, absi(who.hash()) % fb_pool.size(), want_seconds)
		if _covers(fb, want_seconds):
			best = fb
	if best.is_empty():
		best = String(pool[start])
	if not r.play_bvh(BVH_DIR + best + ".bvh", blend):
		return false
	r.set_bvh_speed_for(want_seconds)
	return true


## Best-fitting take in a pool, rotating from `start` so the same character
## keeps the same take while a whole scene plays.
##
## Score: 0 when the take exactly fills the line at 1.0x, rising as the mismatch
## grows, with a heavy penalty for takes too short to cover it. Durations are
## read from the files themselves, so this stays true if the library is replaced
## — a hard-coded table would silently rot.
func _best_fit(pool: Array, start: int, want_seconds: float) -> String:
	var best := ""
	var best_score := 1e9
	for k in pool.size():
		var nm := String(pool[(start + k) % pool.size()])
		var d := _bvh_duration_of(BVH_DIR + nm + ".bvh")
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


## Can this take fill `seconds` of line without running out and holding still?
## The rig clamps stretch at BVH_MIN_SPEED, so the most screen time a take can
## ever cover is `duration / BVH_MIN_SPEED`. Below that the body freezes part
## way through the sentence, which is the defect this whole layer exists to fix.
func _covers(clip_name: String, seconds: float) -> bool:
	if clip_name.is_empty():
		return false
	var d := _bvh_duration_of(BVH_DIR + clip_name + ".bvh")
	return d > 0.01 and d / RigClass.BVH_MIN_SPEED + 0.02 >= seconds


## Cached duration of a clip file, in seconds of PLAYABLE time. Parsing a 1.4 MB
## BVH to answer this is ~40 ms, and the selector asks about every candidate in
## the pool on every line, so the answers are kept. Keyed by path and never
## invalidated: these are shipped assets.
var _bvh_dur_cache := {}

func _bvh_duration_of(path: String) -> float:
	if _bvh_dur_cache.has(path):
		return float(_bvh_dur_cache[path])
	var clip = BVHLoaderClass.load_from_file(path)
	var d := 0.0
	if clip != null:
		# The head frame is a synthetic reference pose and `create_plan` skips it;
		# counting it here would overstate every take by one frame, which is
		# enough to pick the wrong clip at a boundary.
		d = maxf(clip.get_duration() - clip.frame_time, 0.0)
	_bvh_dur_cache[path] = d
	return d


func _show_line() -> void:
	if _index >= _lines.size():
		finish()
		return
	var l: Dictionary = _lines[_index]
	var who := String(l.get("who", ""))
	var text := String(l.get("text", ""))
	hud.show_subtitle(who, text)

	# A line with no speaker is narration, not the hero talking. Treating who==""
	# as the hero made him mouth the narration: m16 has two narration lines and
	# nothing else, and the hero's jaw measured 29.7 mm of travel over 319 frames
	# of pure voice-over.
	# Line length is needed by the capture selector further down (_start_bvh_for
	# picks a take to FIT this line), so it is computed here rather than at the
	# end of the function where it used to live. Reading a value before it is
	# assigned would have been 2.0 for every line — the initialiser — and every
	# take would have been stretched to two seconds.
	#
	# Chinese reads at roughly 5 characters a second in a game subtitle; give a
	# floor so a two-word line still has weight.
	_line_time = maxf(1.5, text.length() / 5.2)
	_timer = _line_time

	var hero_speaking := who == _hero_name()
	var other_speaking := who != "" and not hero_speaking
	talking = {"hero": hero_speaking, "other": other_speaking}
	# Cut when the SPEAKER changes — shot / reverse-shot, the way a conversation
	# is actually covered on film. Before this the subject swapped every line while
	# the lens merely EASED from one shoulder to the other over about a second,
	# which reads as a slow drunken pan rather than coverage, and it was what let
	# the position be re-solved from a moving start every frame.
	var speaker := "" if who == "" else ("hero" if hero_speaking else "other")
	# Point `other_rig` at whoever this line belongs to. Without this the shot
	# framing, the anchor, the face lamp and the mouth all stayed on the FIRST
	# non-hero speaker for the whole scene, so in m01 (达斯汀, 卢卡斯, 威尔) 卢卡斯's
	# line was spoken by 达斯汀's body and framed as 达斯汀 — the subtitle named one
	# character and the picture showed another.
	if who != "" and who != _hero_name() and cast.has(who):
		other_rig = cast[who]
	if speaker != _speaker:
		_speaker = speaker
		_cut = true
	# Also cut when the scene partner CHANGES while the hero is not speaking: two
	# different listeners in consecutive lines are two different pictures, and
	# easing between them reads as a pan across faces rather than as coverage.
	if other_rig != _partner:
		_partner = other_rig
		_cut = true
	if other_rig:
		# Per LINE, not per character: the listener's pose tracks what he is
		# actually saying this line, and falls back to his own signature style when
		# the words carry no signal. `listen` is used for a line he is hearing.
		other_rig.play_gesture(gesture_for(who, text))
		# The BODY is driven by a captured performance instead; the gesture above
		# still runs because it drives the face and the arms' fine detail, and the
		# capture's global override blends over the top of it rather than
		# replacing it. See `rig.gd:_update_bvh`.
		_start_bvh_for(other_rig, who, text, not hero_speaking)
	# DRIVE THE HERO TOO.
	#
	# `cast` contains only the scene partners; the player's rig lives on `rig`
	# (and `player.rig`), so driving only `cast` and `other_rig` left Mike on
	# the procedural path through every conversation — the exact "he never
	# takes his hands out of his pockets" failure. Both speakers get a take:
	# the one whose line it is gets the speaking performance, the listener
	# gets the captured listening idle.
	var hero_rig_node: Node3D = rig if rig != null else (player.rig if player != null else null)
	if hero_rig_node != null and is_instance_valid(hero_rig_node) and hero_rig_node.has_method("play_bvh"):
		_start_bvh_for(hero_rig_node, "hero", text, hero_speaking)

	# Pick the shot for this line. The first line (or any line after a
	# narration beat) opens WIDE so the location lands before the talking
	# starts; everywhere else alternates over-the-shoulder singles and an
	# occasional tight reaction on whoever is listening.
	# Solo scenes plan their own shots in `update_cutscene_camera` (wide / mid /
	# close), so the pair ladder must not run here and leave `_cut` set on a frame
	# where the solo plan did not intend a cut. That cross-talk cost one spurious
	# snap per scene, on line 1, before the guard.
	if other_rig != null:
		var want := "ots"
		if _index <= 0 or who == "":
			want = "wide"
		elif _index % 4 == 3:
			# Every fourth line, cut to the listener's face. Placed on a fixed
			# cadence rather than "whenever the listener is silent", because a
			# silent listener is the normal state and cutting on every silence
			# would make the picture flicker between two identical framings.
			want = "reaction"
		if want != _shot_kind:
			_shot_kind = want
			_cut = true
	# Push-in depth follows the whole scene, not the line, so the frame does
	# not reset when the speaker changes.
	_push = clampf(float(_index) / maxf(1.0, float(maxi(1, _line_count - 1))), 0.0, 1.0)


func _process(dt: float) -> void:
	if not active:
		# Let both lamps die away over a few frames instead of vanishing on the
		# frame the scene ends. `update_cutscene_camera` stops being called at the
		# same instant, so the fade has to live somewhere that still runs.
		if _fill_w > 0.0:
			_tick_fill(dt, 0.0)
		if _fill2_w > 0.0:
			_tick_fill2(dt, 0.0)
		return
	if other_rig:
		var speaking_other := bool(talking.get("other", false))
		# Every member of the cast is animated every frame, not just the one this
		# line belongs to. A mission with three scene partners used to spawn one;
		# now that all three stand there, leaving the other two un-animated would
		# put two frozen bodies in the background of every shot, which reads worse
		# than them being absent. Only the current partner can be the speaker.
		#
		# Stand the scene partner on a downloaded clip instead of the procedural
		# idle. A conversation is where a synthesized stance reads worst: the body
		# is held still for two seconds at a time while only the mouth moves, which
		# is exactly what the user objected to. The clip is chosen once per state
		# change — `play_action` early-outs on the same action, and re-resolving the
		# library every frame would instantiate the whole mannequin 60 times a second.
		#
		# The mouth is NOT left to the clip: the libraries' Idle clips carry no jaw
		# track, and `rig.gd` re-solves the jaw after the clip precisely so a
		# speaking character still moves its lips.
		for w in cast:
			var r: Node3D = cast[w]
			if r == null or not is_instance_valid(r):
				continue
			var is_speaking: bool = speaking_other and r == other_rig
			# The procedural library is stood down while a capture is driving the
			# body: both layers write global pose overrides, and running both means
			# whichever wrote last wins — measured as the body flickering between a
			# captured gesture and the library's idle on alternate frames.
			# `play_bvh` already released the library blend when it started; this
			# keeps it released instead of re-arming it every state change.
			if not r.bvh_playing():
				var want_clip := "talk" if is_speaking else "idle"
				if r.mocap_action != want_clip:
					if r.play_action(want_clip):
						r._mc_want_blend = 1.0
			# Listeners get a captured idle too, so the whole group is alive rather
			# than one moving body surrounded by held poses.
			var cur_text := ""
			if not _lines.is_empty():
				cur_text = String((_lines[mini(_index, _lines.size() - 1)] as Dictionary).get("text", ""))
			_start_bvh_for(r, String(w), cur_text, is_speaking, 0.5)

			# TLOU Dynamic Look-At gaze tracking for NPCs and companions
			var hero_head: Vector3 = player.rig.head_position() if player.rig != null else Vector3.ZERO
			if is_speaking:
				if hero_head != Vector3.ZERO:
					r.look_at_target = hero_head
					r._target_look_at_weight = 0.85
			else:
				var spk_pos: Vector3 = hero_head if bool(talking.get("hero", false)) else (other_rig.head_position() if other_rig != null else hero_head)
				if spk_pos != Vector3.ZERO:
					r.look_at_target = spk_pos
					r._target_look_at_weight = 0.75

			r.animate(dt, 0.0, is_speaking)

		# Animate the hero every frame too, through the same capture path.
		var hero_r: Node3D = rig if rig != null else (player.rig if player != null else null)
		if hero_r != null and is_instance_valid(hero_r):
			var hero_spk := bool(talking.get("hero", false))
			if not hero_r.bvh_playing():
				var want_clip := "talk" if hero_spk else "idle"
				if hero_r.mocap_action != want_clip:
					if hero_r.play_action(want_clip):
						hero_r._mc_want_blend = 1.0
			var cur_line_text := ""
			if not _lines.is_empty():
				cur_line_text = String((_lines[mini(_index, _lines.size() - 1)] as Dictionary).get("text", ""))
			_start_bvh_for(hero_r, "hero", cur_line_text, hero_spk, 0.5)
			if other_rig != null:
				hero_r.look_at_target = other_rig.head_position()
				hero_r._target_look_at_weight = 0.85 if hero_spk else 0.70
			hero_r.animate(dt, 0.0, hero_spk)
	_timer -= dt
	if _timer <= 0.0:
		_index += 1
		_show_line()
	# The map overlay blocks the hero's own input, but these two reads went
	# straight to Input: Z could open the map mid-scene and Enter then ENDED the
	# mission and wrote the save with the overlay covering the screen (measured:
	# done_count 1->2, save 21->32 bytes). Space advanced lines the same way.
	if hud and hud.map_root.visible:
		return
	# Space skips the current line.
	if Input.is_action_just_pressed("advance") and _timer < _line_time - 0.35:
		_index += 1
		_show_line()
	if Input.is_action_just_pressed("skip_scene"):
		finish()


func hero_talking() -> bool:
	return bool(talking.get("hero", false))


## The line on screen right now, so a caller can look at what is being SAID
## without reaching into `_lines`. Returns "" when no line is showing.
func current_line_text() -> String:
	if _index < 0 or _index >= _lines.size():
		return ""
	return String((_lines[_index] as Dictionary).get("text", ""))


func current_line_who() -> String:
	if _index < 0 or _index >= _lines.size():
		return ""
	return String((_lines[_index] as Dictionary).get("who", ""))


func _lock_camera(on: bool) -> void:
	if camera == null:
		return
	camera.set_meta("locked", on)


func _tween_fov(target: float, seconds: float) -> void:
	if _fov_tween and _fov_tween.is_valid():
		_fov_tween.kill()
	_fov_tween = create_tween()
	_fov_tween.tween_property(camera, "fov", target, seconds)


## Frame the pair: stand behind and just to the outside of the hero's shoulder,
## looking at the listener's head. This is the shot the whole mission is built
## around, so it is computed from the actual head bones rather than eyeballed.
func update_cutscene_camera(dt: float) -> void:
	if not active or rig == null:
		return
	if other_rig == null:
		# Solo scene: three framings instead of one continuous orbit.
		#
		# This branch used to be a single 13.96 s arc at 0.54 m/s and nothing else.
		# `_shot_kind` was computed by `_show_line` and then never read here, so all
		# 14 solo scenes — a quarter of the game's cutscene minutes — had exactly
		# zero cuts, while their two-hander counterparts cut every 2.2 s. One
		# unbroken orbit for twenty seconds reads as a screensaver, not as a scene.
		#
		# The ladder mirrors the conversations' vocabulary, applied to one person:
		#   wide  — a full-body establishing frame, so the PLACE lands first
		#   mid   — the head-and-shoulders framing the old arc was always at
		#   close — a tight single for the strongest line
		# Chosen on a per-line cadence like the pair scenes, so the editing rhythm
		# is consistent whether or not anyone else is in the shot, and cut (not
		# eased into) for the same reason every other shot cuts.
		#
		# `_show_line` already consumed `_shot_kind` for the pair vocabulary
		# ("wide"/"ots"/"reaction"). The solo plan needs its own ladder, so it
		# keeps its own variable — overwriting `_shot_kind` here would feed a solo
		# value back into the pair branch on the next scene.
		#
		# Only the OPENING line goes wide. An earlier draft also forced wide on
		# every narration line (`who == ""`), which in m19 is four of nine lines —
		# the scene would have pulled all the way out, come back in, and repeated,
		# and the narrator's beats are the ones that most need a face on them.
		var solo_kind := "mid"
		if _index <= 0:
			solo_kind = "wide"
		elif _index % 3 == 2:
			solo_kind = "close"
		var base: float = rig.rotation.y
		# A slow drift WITHIN the shot, not between shots. Each framing gets its
		# own small swing so a held shot still breathes; the swing is deliberately
		# slower than the old 0.45 rad/s, which was fast enough to read as the
		# camera hunting rather than relaxing.
		var swing: float = sin(_shot_time * 0.28) * 0.22
		_shot_time += dt
		var hp: Vector3 = rig.head_position()
		# Per-framing distance and height. These are the same three sizes the pair
		# scenes use (wide ~4.4 m, ots ~2.0 m, a single ~1.15 m), so a solo scene and
		# a conversation cut to the same visual rhythm instead of two different
		# grammars. The eye-level rule from the two-shot holds in all three: above
		# the head, aimed at the chest.
		var dist := 2.0
		var lift := 0.34
		var aim_lift := -0.28
		var fov := OTS_FOV
		match solo_kind:
			"wide":
				dist = 4.4
				lift = 0.55
				aim_lift = -0.34
				fov = WIDE_FOV
			"mid":
				# The eye-level rule from the two-shot — lens above the head, aimed
				# at the CHEST — is a rule about a 4.2 m wide, where it shows a body
				# and a metre of the place behind it. Applied at 2.0 m it tilts the
				# lens down 17 degrees (0.34 above the head, aiming 0.28 below it)
				# and the frame fills with the top of the subject's head: measured
				# on the first take of m19 (`shots/solo/02_mid.png`), the crown was
				# the most prominent thing in the picture and the eyes were a sliver
				# under the brow. A head-and-shoulders shot aims at the HEAD.
				lift = 0.10
				aim_lift = -0.06
				fov = OTS_FOV
			"close":
				# 1.15 m at the 26-degree lens was measured clipping the crown
				# square off the top of the frame (`shots/solo/03_close.png`): at
				# that distance the lens sees 2*1.15*tan(13) = 0.53 m vertically
				# around a point 0.12 m below the head bone, so everything above
				# head+0.15 falls outside — and a crown sits at about head+0.20.
				# A portrait whose subject has no top of head reads as a framing
				# mistake, not as a tight shot. Same lens, 1.60 m back: 0.74 m of
				# vertical coverage from head-0.47 to head+0.27, which holds the
				# whole head with a little air and still puts his head 1.7x larger
				# on screen than the mid shot (0.79 / 1.64 / 2.71 head-heights
				# across wide / mid / close).
				dist = 1.60
				lift = 0.06
				aim_lift = -0.10
				fov = REACTION_FOV
		var want := hp + Vector3(sin(base + swing) * dist, lift, cos(base + swing) * dist)
		var look_solo := hp + Vector3(0, aim_lift, 0)
		# Off-centre composition. Every shot in this game put its subject exactly on
		# the optical axis, which is the one framing choice a still camera never
		# makes: dead centre reads as a passport photo, and with the subtitle band
		# across the bottom it leaves both the face and the place with nowhere to
		# sit. Slide the AIM point sideways by an eighth of the frame width at the
		# subject's distance, so the head lands a third of the way in and the
		# remaining two thirds carry the room.
		#
		# The shift is in CAMERA space (the lens's own right-hand vector), not world
		# space, so it stays a composition choice however the hero is turned. The
		# side is fixed for the whole scene rather than alternating per shot: a
		# conversation that flips the subject from one third to the other every two
		# seconds reads as the camera having no idea where to look, and a solo scene
		# has no line to cross, so there is nothing to earn the change.
		var cam_right := Vector3(cos(base + swing), 0, -sin(base + swing))
		var hw := dist * tan(deg_to_rad(fov) * 0.5) * (16.0 / 9.0)
		look_solo += cam_right * (hw * (1.0 / 6.0))
		# Clearance scales with the framing, but never below 0.85 m. `_clear_of_walls`
		# slides the lens IN toward the focus until it clears a wall, and the old
		# solo `keep` of 0.30 m let that slide land the lens 30 cm from the hero's
		# chest — with `camera.near` at 0.05 m nothing clips it away, so the shot
		# became the inside of his jacket. 0.85 m is still well inside the 2.0 m
		# mid, so the ladder survives being pressed against a building; it just
		# stops the tight shot from becoming a collision.
		want = _clear_of_walls(look_solo, want, clampf(dist * 0.60, 0.85, 2.6))
		if solo_kind != _solo_kind:
			_solo_kind = solo_kind
			_cut = true
		# `_aim` holds the framing it chose on the cut frame, which is what keeps a
		# wall from re-solving the lens every frame — but held to the letter it
		# freezes the whole shot, and a 5 s close-up of a still head is lifeless.
		# Walk the held anchor toward the breathing `want` slowly enough that the
		# move is felt rather than seen (0.9/s weight). Pair shots deliberately do
		# not get this: their framing is solved against a second body and drifting
		# it would slide the listener's shoulder out of the corner.
		if not _shot_first and not _cut:
			_shot_anchor = _shot_anchor.lerp(want, Humanoid.ease_w(dt, 0.9))
		# Route through `_aim` rather than writing the transform here: it owns the
		# cut-or-ease decision, the per-shot lens, and `place_fill_light`, which
		# points each rig's own fill at the lens actually shooting. The old solo
		# branch skipped all three, so its lens stayed at whatever field of view the
		# gameplay camera left behind.
		_aim(want, look_solo, dt, 3.0, fov)
		# Only one face in the frame, so the lamp goes on the hero's and the
		# supporting-body lamp is explicitly faded out (there is nobody else).
		_place_face_fill(_face_point(rig), dt)
		_place_other_fill(null, dt)
		return
	var hero_head: Vector3 = rig.head_position()
	var other_head: Vector3 = other_rig.head_position()

	# --- WIDE: the establishing shot ---------------------------------------
	# Stand off along the hero's own facing at a distance that fits both people
	# and a slice of the surroundings, so the scene opens on WHERE it happens.
	# The pair's midpoint is the subject; a fixed side offset keeps the two
	# bodies from stacking, and the lens sits at chest height rather than eye
	# height so the town behind them is in the frame too.
	if _shot_kind == "wide":
		# CENTROID, not the pair's midpoint. A scene with three partners fans them
		# around the hero at up to +/-36 deg, and the midpoint of "hero + current
		# partner" is a point on one end of that arc: measured on m01, the wide's
		# horizontal half-width at 4.2 m was 2.39 m while the outer speaker stood
		# 2.25 m off the pair axis — most of the group was at the frame border or
		# outside it, and the establishing shot of a three-person scene showed two
		# people. Averaging every body the scene actually casts puts the group in the
		# middle of its own picture. It also honours the two-hander case exactly,
		# because a cast of one makes the centroid the midpoint.
		var cent := hero_head
		var n := 1
		for w in cast:
			var c: Node3D = cast[w]
			if c != null and is_instance_valid(c):
				cent += c.head_position()
				n += 1
		if n > 1:
			cent /= float(n)
		cent.y = maxf(cent.y, hero_head.y)
		var mid := cent
		var face: float = rig.rotation.y
		# Stand off far enough for the WHOLE group. At the fixed 4.2 m the wide's
		# horizontal half-width is 2.39 m; a fan of three bodies is wider than that
		# once the centroid is used, so the lens backs off by whatever the group's own
		# radius requires and never comes closer than the old 4.2 m. The cap keeps a
		# five-body fallback cast from turning the establishing shot into a postcard.
		var group_r := 0.0
		var body_count := 0
		for w in cast:
			var c: Node3D = cast[w]
			if c != null and is_instance_valid(c):
				var d := c.global_position - Vector3(cent.x, c.global_position.y, cent.z)
				group_r = maxf(group_r, Vector2(d.x, d.z).length())
				body_count += 1
		var half_w := tan(deg_to_rad(WIDE_FOV) * 0.5) * (16.0 / 9.0)
		var stand := 4.2
		if body_count >= 2 and group_r > 0.0:
			stand = maxf(stand, (group_r + 0.85) / maxf(half_w, 0.2))
		stand = minf(stand, 6.4)
		# Perpendicular to the pair, so neither body eclipses the other.
		var perp := Vector3(cos(face), 0, sin(face))
		var back := Vector3(sin(face), 0, cos(face))
		var shot := mid - back * stand + perp * (stand * 0.5)
		shot.y = mid.y + 0.45
		var look_wide := mid + Vector3(0, -0.22, 0)
		shot = _clear_of_walls(look_wide, shot, 1.6)
		_aim(shot, look_wide, dt, 4.0, WIDE_FOV)
		# The wide shows both bodies at 4.2 m, where each head is small. Light the
		# person the shot is actually about - the speaker, or the hero when the line
		# is narration - so the face that carries the scene is the one the fill
		# reaches.
		var hero_says_w := bool(talking.get("hero", false))
		_place_face_fill(_face_point(rig if hero_says_w else other_rig), dt)
		# A wide shows BOTH people, so the non-speaking body is always in frame
		# here and always gets the supporting lamp.
		_place_other_fill(other_rig if hero_says_w else rig, dt)
		return

	# Shot / reverse-shot, the way a conversation is actually covered: each line
	# is framed on whoever is speaking, seen from just past the other person's
	# shoulder. A single fixed two-shot was tried first and the speaker's face
	# came out at about 8% of frame height — at that size a moving mouth is a
	# couple of pixels and the whole lip-sync effort is invisible.
	var hero_speaking := bool(talking.get("hero", false))
	var subject: Vector3 = hero_head if hero_speaking else other_head
	var anchor: Vector3 = other_head if hero_speaking else hero_head

	# REACTION: cut to the listener, tighter, so a silent beat has a face on it.
	# The subject is whoever is NOT speaking; the lens comes in close and low
	# enough that the eyes are the frame.
	if _shot_kind == "reaction":
		# The LISTENER is the subject; the speaker is behind the lens. The lens
		# must therefore sit on the listener's FRONT side — the side their face is
		# turned to — or it photographs the back of their head. The first cut put
		# it at `subject - to_speaker * 0.95`, i.e. behind the listener, and every
		# reaction shot was a wall of black hoodie: measured on m13, the listener's
		# face was not in the frame at all and the speaker showed as a grey sliver
		# at the left edge.
		subject = anchor
		# The face the listener is turned toward is the SPEAKER's. This read is
		# inverted from the ots branch above: there the subject is the speaker, here
		# the subject is the listener, so the speaker is the OTHER head. Getting it
		# backwards put the lens behind the listener and photographed the back of a
		# hoodie — measured on m13 line 7, the listener's head landed at ndc
		# (-1.70, 3.42), i.e. entirely outside the frame.
		var speaker_head: Vector3 = hero_head if hero_speaking else other_head
		var facing := speaker_head - subject
		facing.y = 0.0
		if facing.length() < 0.01:
			facing = Vector3(0, 0, 1)
		facing = facing.normalized()
		var side_r := Vector3(-facing.z, 0, facing.x)
		# In front of the listener, off to one side so the speaker's shoulder is
		# still in the picture. 1.55 m at a 32 deg lens frames head and shoulders.
		var close := subject + facing * 1.55 + side_r * 0.62
		close.y = subject.y + 0.02
		var look_r := subject + Vector3(0, -0.06, 0)
		close = _clear_of_walls(look_r, close, 0.75)
		# `facing` points from the listener TOWARD the speaker, and the pair stand
		# 1.61 m apart, so 1.55 m along it puts the lens essentially ON TOP of the
		# speaker: measured on m02's reaction shots, cam->speaker 0.66 m / 0.68 m.
		# The speaker is mid-gesture there, so an arm sweeping in front of his chest
		# crosses the lens — the captured GIF's reaction shot is a white sleeve, with
		# the listener's face reduced to a corner. A person 0.7 m away cannot be
		# "behind the camera"; push the lens clear of the speaker's body.
		close = _clear_of_point(close, speaker_head, ANCHOR_MIN)
		_aim(close, look_r, dt, 6.0, REACTION_FOV)
		# The reaction shot is a close-up on the LISTENER's face, so that is the
		# face the lamp has to reach.
		#
		# In a reaction shot the SUBJECT IS THE LISTENER: `subject` was reassigned
		# to `anchor` at the top of this branch, and the speaker is the body beside
		# the lens. This line used to read `rig if hero_speaking else other_rig`,
		# i.e. the SPEAKER — the inverse — so the lamp lit whichever face was out
		# of frame. Measured on m01: the lamp stood 1.04-1.17 m from the in-frame
		# face and lit the other one, and switching it on moved the visible face
		# from 57/255 to 59/255 (probe_two_shot_exposure.gd, reaction_off/on).
		var listener: Node3D = other_rig if hero_speaking else rig
		_place_face_fill(_face_point(listener), dt)
		# The speaker stands beside the lens in this shot, not in it, so the
		# supporting lamp is faded out — `_place_other_fill` also checks the
		# frustum, and this states the intent at the call site.
		_place_other_fill(null, dt)
		return

	var axis := subject - anchor
	axis.y = 0.0
	if axis.length() < 0.01:
		axis = Vector3(0, 0, 1)
	axis = axis.normalized()
	# --- the 180-degree line ------------------------------------------------
	# `axis` flips sign with the speaker (it points anchor -> speaker), so a
	# lateral offset derived from it flipped too, and the reverse shot landed on
	# the OTHER side of the line. That is the classic axis-crossing cut: measured
	# on m02 (probe_axis.gd), the listener's screen-x was -0.70 in the hero's
	# over-the-shoulder and -0.73 in the other's, i.e. the same side twice, and
	# both speakers looked the same way. A viewer reads that as two people
	# standing side by side talking at a wall, not at each other — and it is the
	# most frequent cut in every two-hander.
	#
	# The offset must therefore come from the PAIR's axis, which does not depend
	# on who is talking: `other_head - hero_head` is the same vector whichever
	# line we are on. Only the direction back toward the lens keeps using the
	# per-speaker `axis`.
	var pair_axis := other_head - hero_head
	pair_axis.y = 0.0
	if pair_axis.length() < 0.01:
		pair_axis = Vector3(0, 0, 1)
	pair_axis = pair_axis.normalized()
	# Which side of that line, though? The rule only requires BOTH shots to be on
	# the same side; it does not say which. Negating this constant chooses the
	# other side for the WHOLE conversation, and the two choices are not equal:
	# the first fix put both shots on the side the hero's own over-the-shoulder
	# had not been on, and his face went from 126.8/255 to 72.2 — the lens now
	# looks at him against the building, from his shadowed side, so the face lamp
	# arrives at a grazing angle and buys 16% instead of what it bought before.
	# This sign keeps the hero's shot where it was and moves the OTHER speaker's
	# to meet it, which still satisfies the line and does not re-light the hero.
	var side := Vector3(pair_axis.z, 0, -pair_axis.x)

	# Step in toward the speaker and out to the side, so the anchor's head sits
	# outside the frame edge and the speaker's face fills roughly a quarter of
	# the picture. The lateral offset is what keeps the listener from blocking.
	#
	# The lens must sit ABOVE head height. Placing it 5 cm above the head put it
	# level with the chin, so every conversation was photographed from below: the
	# forehead hit the top of the frame, the chest filled the bottom, and the
	# lower body was cropped out entirely. A camera a little above the eyes, aimed
	# at the upper chest, frames a person the way a conversation shot should.
	# The rigs are 1.45-1.86 m and the head bone sits near the top of that, so a
# WHICH head it sits above matters. Hanging the lens off the SUBJECT was the
# long-standing rule here, and it is wrong for exactly the case that matters:
# when the pair differ in height the lens drops to the tall one's chest, so the
# tall one's head leaves the top of the frame and their torso covers the bottom
# — measured on m02 line 2, the picture was a pair of legs and a white sleeve.
# The rule is now the ANCHOR's head: the person whose shoulder the shot looks
# over keeps a head-and-shoulders shape at the frame edge regardless of how the
# two heights compare.
	# Behind the anchor, not in front of it. `axis` points anchor -> speaker, so
	# the lens goes BACK along it and out to one side; the anchor then sits
	# between the lens and the speaker, filling one edge of the frame.
	#
	# The ratio of those two offsets is the whole shot, and it was wrong: 0.85 out
	# / 0.55 back is atan(0.85/0.55) = 57 degrees off the view axis, while a 32
	# degree lens on a 16:9 frame only reaches 27 degrees to the edge. The anchor
	# was therefore ALWAYS outside the picture — measured on m13, its head landed
	# at ndc x = +1.78 and +2.28 — so every "over the shoulder" shot was in fact a
	# solo portrait of the speaker. The ratio is now set from the lens: the anchor
	# sits at ~20 degrees, just inside the 27-degree edge, which puts its head
	# near the frame border and about a fifth of it overlapping.
	# Chosen by RENDERING candidates, not by scoring them.
	#
	# Two sweeps of analytic scoring both picked framings that measured well and
	# looked like garbage: the lens parked 0.22 m beside the listener put a white
	# sleeve across half the picture, and the "anchor at 86% of the half-angle"
	# winner was the listener's whole torso. Geometry cannot tell a shoulder at
	# the border from a body in the middle of the frame. probe_ots_render.gd
	# photographs eight candidates around a real pair instead, and the numbers
	# below are the ones that produced a picture where the speaker is centred at
	# full height and the listener's head is a shape in the near corner:
	#
	#   back  out  fov | what the frame actually shows
	#   1.30  0.55  32 | speaker head 8% of height — a distant figure
	#   1.30  0.34  20 | speaker 15.5%, listener's head 43% and in the middle
	#   0.55  1.05  34 | speaker full height, listener's head in the right corner
	#
	# The move that made it work is `out` going UP, not back going down: a lens a
	# metre to the side clears the listener's body entirely, so what overlaps the
	# frame is a head at the edge rather than a torso through the middle.
	const OTS_BACK := 0.55
	const OTS_OUT := 1.05
	var want := anchor - axis * OTS_BACK + side * OTS_OUT
	# Lens at the SPEAKER's eye height. Tying the height to the anchor put the
	# lens at the listener's head — 1.08 m when Mike (1.59) was talking — so the
	# camera looked up at every speaker from chest level: the face tilted away, the
	# shoulders filled the bottom of the frame and the listener showed as a black
	# slab. A conversation is shot at eye level of the person being looked at.
	# Lens just above the ANCHOR's head, not at the SUBJECT's eye height. The two
	# people here differ by 39 cm (1.45 vs 1.84 m); tying the height to the subject
	# drops the lens to the tall listener's chest, which puts the listener's head
	# above the top of the frame and her torso across the bottom of it — measured
	# on m02 line 2, where the picture was a pair of legs and a white sleeve. The
	# rendered candidates that produced a proper over-the-shoulder all sat at
	# anchor.y + 0.10, so that is the rule.
	want.y = anchor.y + 0.10
	var look := Vector3(subject.x, subject.y - 0.14, subject.z)
	# Eight of the forty-two markers sit close enough to a building that this
	# offset lands the camera inside the wall — measured over every approach
	# point inside the trigger radius, up to 22% of them on m20. Pull the shot
	# back toward the subject until the sightline is clear.
	# MIN_STANDOFF, not 0.28. The "keep" argument is how close the lens may be
	# pulled toward the speaker when a wall is behind it, and 0.28 m from the chest
	# is 0.28 m from the FACE: the fallback path parks the lens on the speaker's
	# head and the shot becomes a close-up of his hair with the meeting nowhere in
	# frame. At 1.05 m the head fills about a third of the picture, which is the
	# closest a conversation shot should ever get; if a wall forbids even that,
	# swinging round the pair (and then rising over the top) is the right answer,
	# and both of those paths are only tried when keep is out of reach.
	# The push-in belongs to the FRAMING, not to a post-pass. It has to be folded
	# into `want` BEFORE the clearance calls, or the clearance it was given is
	# undone after the fact: 0.20 m of push ate the 0.12 m of margin
	# `_clear_of_walls` had just guaranteed, so every scene whose `_push`
	# approached 1.0 — the last lines of every conversation — pushed the lens
	# 8 cm INTO the wall it had just cleared. With `camera.near` at the engine
	# default of 0.05 m that is not clipped away; it is a wall across the screen.
	#
	# Keeping it before the cut/ease decision is the original, still-valid reason:
	# applied afterwards, every cut to an over-the-shoulder was followed by a
	# ~3-frame, ~1 m drift, and because the drift was recomputed from the moved
	# position each frame the lens travelled AWAY from the framing it had just
	# snapped to — measured gap-to-anchor 0.762 -> 0.840 -> 1.176 -> 1.528 ->
	# 1.824 -> 2.049 across frames 215-220 (probe_reaction_jump.gd).
	if _push > 0.001:
		var toward := look - want
		want = want + toward.normalized() * (0.20 * _push)
	want = _clear_of_walls(look, want, MIN_STANDOFF)
	# Keep the lens off the ANCHOR as well. `_clear_of_walls` measures its pull-in
	# against the focus point, so it will happily park the camera inside the
	# listener: the line it walks back along runs from the speaker's face through
	# the listener's shoulder, and a wall behind the listener cuts that line at
	# whatever distance the wall happens to be. Measured on m02, cam->anchor came
	# down to 0.47 m — inside the listener's chest.
	want = _clear_of_point(want, anchor, ANCHOR_MIN)
	# Cut on the first frame here too. Easing in from the gameplay arm took about
	# a fifth of a second, and the straight line from "3 m behind the hero's back"
	# to "1.5 m to the side of the pair" passes THROUGH the hero: the opening
	# screenshot of every conversation was a close-up of the top of his head, with
	# the first line already on screen. Solo scenes got this cut; pair scenes did
	# not, and they are the 39 scenes that actually have two people in them.
	# One rule for every shot kind: SNAP on a cut, HOLD otherwise. This branch
	# used to test `_shot_first` alone, which the opening wide shot had already
	# consumed — so the first over-the-shoulder of every conversation was a ~0.7 s
	# glide in from behind the hero's back instead of a cut, and every later cut
	# to a new speaker glided too (steps 0.54 / 0.39 / 0.26 m over three frames).
	_aim(want, look, dt, 5.0, OTS_FOV)
	# The over-the-shoulder is a portrait of the SPEAKER seen past the listener's
	# shoulder, so the speaker's mouth is the point the scene is built on. Under a
	# backlit sun it is exactly the point that goes black.
	_place_face_fill(_face_point(rig if hero_speaking else other_rig), dt)
	# The LISTENER is the anchor here: their head sits in the near frame corner
	# and their body crosses the lower third of the picture. Nothing was lighting
	# them, which is the black mass the captured takes show in that corner.
	_place_other_fill(other_rig if hero_speaking else rig, dt)


## Put the lens where the plan says and aim it. One place for the cut/ease
## decision, because every shot kind needs the same rule: SNAP on the frame a
## shot changes (an eased change is a camera move the player did not ask for and
## reads as a bug), EASE within a shot.
func _aim(want: Vector3, focus: Vector3, dt: float, speed: float,
		fov := 0.0) -> void:
	if camera == null:
		return
	# Both characters carry a fill lamp written for the FOLLOW camera's geometry.
	# Point each one at the lens that is actually shooting, or it becomes a hotspot
	# between the lens and the other person. See Rig.place_fill_light.
	if rig != null:
		rig.call("place_fill_light", want)
	for w in cast:
		var c: Node3D = cast[w]
		if c != null and is_instance_valid(c):
			c.call("place_fill_light", want)
	# Per-shot lens. `_tween_fov` is a Tween on the SAME property, so a shot change
	# that cuts must set the fov outright rather than start a second animation
	# fighting the first. Cuts are the only time it changes, which is exactly when
	# a lens change is invisible anyway.
	if fov > 0.0 and absf(camera.fov - fov) > 0.2:
		if _fov_tween and _fov_tween.is_valid():
			_fov_tween.kill()
		if _shot_first or _cut:
			camera.fov = fov
		else:
			_tween_fov(fov, 0.5)
	if _shot_first or _cut:
		camera.global_position = want
		_shot_anchor = want
		_shot_first = false
		_cut = false
	else:
		camera.global_position = camera.global_position.lerp(_shot_anchor,
			Humanoid.ease_w(dt, speed))
	var to := focus - camera.global_position
	if to.length() < 0.01:
		return
	if absf(to.normalized().dot(Vector3.UP)) < 0.9995:
		camera.look_at(focus, Vector3.UP)


## Slide `want` back along the line to `focus` until the segment no longer passes
## through the town's collision geometry. Without this the shot camera is written
## straight into a building and the player watches a conversation from inside a
## wall. `keep` is the minimum stand-off from the focus, so the framing never
## collapses onto the character's face.
func _clear_of_walls(focus: Vector3, want: Vector3, keep: float) -> Vector3:
	if world == null:
		return want
	var space := world.get_world_3d().direct_space_state
	if space == null:
		return want
	var q := PhysicsRayQueryParameters3D.create(focus, want, 0b0001)
	var hit := space.intersect_ray(q)
	if hit.is_empty():
		return want
	var hp: Vector3 = hit["position"]
	var dir := (want - focus).normalized()
	var dist: float = focus.distance_to(hp) - 0.12
	if dist >= keep:
		return focus + dir * dist

	# The wall is closer than the minimum stand-off, so pulling the shot back
	# would jam the lens against the speaker's face. Swing around the speaker
	# instead and take the first bearing that is clear at the full framing
	# distance — the player is backed against a wall, so the shot has to come
	# from somewhere other than straight over their shoulder.
	var rope: float = focus.distance_to(want)
	for a in [0.5, -0.5, 0.9, -0.9, 1.4, -1.4, 2.0, -2.0, 2.7, -2.7]:
		var swung := dir.rotated(Vector3.UP, float(a))
		var cand := focus + swung * rope
		var q2 := PhysicsRayQueryParameters3D.create(focus, cand, 0b0001)
		if space.intersect_ray(q2).is_empty():
			return cand
	# Last resort: rise over the top, which clears anything that is not under a
	# roof, and fall back to the minimum stand-off if even that is blocked.
	var up_dir := (dir * 0.35 + Vector3(0, 1.0, 0)).normalized()
	for h in [0.75, 1.1, 1.5, 2.0]:
		var cand2 := focus + up_dir * (keep + float(h))
		var q3 := PhysicsRayQueryParameters3D.create(focus, cand2, 0b0001)
		if space.intersect_ray(q3).is_empty():
			return cand2
	return focus + dir * keep


## Push `want` away from `point` until it is at least `keep` metres away, in the
## horizontal plane (the lens is allowed to be above or below a head; it is not
## allowed to be inside one). Used for the anchor, which `_clear_of_walls` does
## not know about: it only measures the distance to the FOCUS point, so a wall
## behind the anchor can drag the lens right through the anchor's body.
func _clear_of_point(want: Vector3, point: Vector3, keep: float) -> Vector3:
	var flat := Vector2(want.x - point.x, want.z - point.z)
	var d := flat.length()
	if d >= keep:
		return want
	# Straight out along the horizontal from the anchor, toward where the lens
	# wants to be. Degenerate only when the lens is directly overhead.
	var dir := Vector2(0.0, 1.0)
	if d > 1e-4:
		dir = flat / d
	var out := Vector3(point.x + dir.x * keep, want.y, point.z + dir.y * keep)
	var eye := Vector3(point.x, point.y - 0.14, point.z)
	# Do not recurse: `_clear_of_walls` pulls back toward its own focus, which
	# here is the anchor — it would walk the lens straight back inside it.
	if world == null:
		return out
	var space := world.get_world_3d().direct_space_state
	if space == null:
		return out
	var q := PhysicsRayQueryParameters3D.create(eye, out, 0b0001)
	if space.intersect_ray(q).is_empty():
		return out
	# A wall between the anchor and the corrected position: rise over it rather
	# than settling for a lens inside the anchor's chest.
	for h in [0.5, 0.9, 1.4, 2.0]:
		var cand := out + Vector3(0, float(h), 0)
		var q2 := PhysicsRayQueryParameters3D.create(eye, cand, 0b0001)
		if space.intersect_ray(q2).is_empty():
			return cand
	return out


func finish() -> void:
	if not active:
		return
	active = false
	talking = {"hero": false, "other": false}
	hud.hide_subtitle()
	# Hand the lens back WITHOUT spinning the world. The cutscene camera is framed
	# on the pair from some bearing; the follow camera parks behind the hero at
	# player.yaw, which is unrelated to that bearing — so releasing the lock made
	# the view yank round by up to 170 degrees on the first gameplay frame.
	# Adopting the cutscene lens's own heading as the gameplay yaw keeps the
	# viewing direction, and snapping (rather than easing) removes the 4.7 m
	# position jump as well.
	if camera != null and player != null:
		var f: Vector3 = -camera.global_transform.basis.z
		f.y = 0.0
		if f.length() > 0.01:
			player.yaw = atan2(-f.x, -f.z)
	_lock_camera(false)
	if player != null:
		player.snap_camera()
	_tween_fov(GAMEPLAY_FOV, 0.6)
	# The face lamp is a cutscene light, and it FADES out from here rather than
	# being switched off: `_process` keeps running after `active` goes false and
	# eases the weight to zero over about half a second. Hard-zeroing it here was
	# the first version and it is exactly the pop the fade exists to avoid - the
	# rig's own chest lamp comes back on the same frame, so the face went from "lit
	# by a soft key" to "lit by a different soft key" in one frame.
	# Nothing to write here; `_process` sees `active == false` and runs the fade.
	# Every member of the cast walks off rather than vanishing, so the scene does
	# not end on a pop. `cast` is cleared here, not just `other_rig`: leaving
	# entries behind would let the next scene's `_show_line` find a rig that its
	# own finish() already freed, and `is_instance_valid` checks would then have to
	# be sprinkled through the shot code.
	#
	# The shrink is relative to each rig's OWN scale, which is not 1 any more —
	# `_spawn_listener` gives each partner a derived size. Tweening to a flat
	# Vector3.ONE*0.01 would first GROW every rig back to unit size, a visible pop
	# at the very moment the fade exists to avoid.
	# Hand the bodies back to the procedural rig BEFORE the rigs are freed, so the
	# blend back runs while there is still something to blend. The capture would
	# otherwise be cut off mid-pose and the tween would shrink a body frozen in a
	# captured gesture.
	for w in cast:
		var rc: Node3D = cast[w]
		if rc != null and is_instance_valid(rc) and rc.has_method("stop_bvh"):
			rc.stop_bvh(0.35)
	if rig != null and is_instance_valid(rig) and rig.has_method("stop_bvh"):
		rig.stop_bvh(0.35)
	other_rig = null
	_partner = null
	for w in cast:
		var r: Node3D = cast[w]
		if r == null or not is_instance_valid(r):
			continue
		var tw := create_tween()
		tw.tween_property(r, "scale", r.scale * 0.01, 0.35)
		tw.tween_callback(r.queue_free)
	cast.clear()
	scene_finished.emit()