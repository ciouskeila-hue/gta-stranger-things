class_name Rig
extends Node3D
## One animated character, driven by procedural IK.
##
## The imported rigs do not share a usable local-axis convention: the same
## euler triple that raises an arm on Mike's reconstruction swings it sideways
## on the crowd scans, and measuring the composition law gave results that
## disagreed with themselves. Fighting that per-bone is a losing game, so the
## animation never writes local eulers at all.
##
## Instead each frame computes where the joints should BE in space — foot
## targets on the ground, hand targets in front of the chest, a spine and head
## aim — and solves the limb chains with two-bone IK, writing the result as
## global pose overrides. That works identically on any humanoid rig whose
## proportions are read from the rest skeleton, which is exactly what the
## reconstruction (1.45 m) and the photogrammetry scans (1.73-1.86 m) are.
##
## Rig-local space is the character's own frame: +X right, +Y up, +Z forward,
## feet on y = 0. The Rig node is placed and yawed in the world by the caller.

const BVHLoaderClass = preload("res://scripts/bvh_loader.gd")
const BVHRetargetClass = preload("res://scripts/bvh_retarget.gd")
## BVH_MIN_SPEED lives on Rig (below) because Rig is what clamps the stretch.
## Director preloads this file and reads the constant, so the selector and the
## playback cannot drift apart on how long a take can be made to last.

## Where each built-in character's model lives.
##
## This is only the SHIPPED set. `build()` looks for
## `res://assets/people/<id>.glb` first, so replacing a character is a file copy:
## drop the new model in under the character's id and it is used on the next
## launch. Nothing else has to be edited — the bone names do not have to match,
## because `Humanoid.project_map` resolves them (see `_bind_names`).
const RIGS := {
	"mike": "res://assets/people/mike_fixed.glb",
	"hopper": "res://assets/people/eric.glb",
	"eleven": "res://assets/people/claudia.glb",
	"carla": "res://assets/people/carla.glb",
	"nancy": "res://assets/people/nancy.glb",
}

## Where a drop-in replacement is looked for: one dedicated folder, and nothing
## else. Deliberately NOT `res://assets/people/` itself — `mike` ships as
## `mike_fixed.glb` while an older `mike.glb` sits beside it, so scanning that
## folder by id would silently swap in the unrepaired mesh.
##
## The file types are what actually arrives in practice: `.glb`/`.gltf` from a
## web generator or Blender, `.scn`/`.res` from a Godot-native export. A missing
## folder is skipped, so the user can just create it and drop a file in.
const MODEL_DIRS := ["res://assets/people/custom/"]
const MODEL_EXTS := [".glb", ".gltf", ".scn", ".res"]

const HEIGHT := {"mike": 1.45, "hopper": 1.86, "eleven": 1.84, "carla": 1.73, "nancy": 1.63}

## Cracks, measured. `probe_cracks.gd` on the shipped mike mesh: 0 of 11610
## vertices have their nearest unjoined neighbour closer than 0.5 mm, and the whole
## population sits between 1 mm and 5 mm. That is an exporter seam, not geometry:
## every snippet's boundary vertices are duplicated and offset by 1-5 mm, so on a
## dark garment the background shines through as white pinpricks and a vertical
## slit down the thigh (shots/_zoom/zoom_jacket.png, zoom_jeans.png).
##
## No weighting scheme can close a crack, because the crack is in the POSITIONS.
## The weights recorded here are the fix that does not need the artist: welding the
## seam in the weight field is pointless (the two sides already share a position
## within 5 mm), but welding it in GEOMETRY is the correct repair, and the harness
## for it lives in `_weld_cracks`.
const CRACK_WELD := 0.006

## Distance, in metres, from a vertex to the rest segment of a bone that owns part
## of it, beyond which that influence is not a real bind and is stripped.
##
## Why 0.35 and not a tighter number, measured with `probe_skin_dist.gd` over all
## four shipped bodies: the influence-weighted distance histogram has a long, thin
## tail and almost all of the weight is legitimately close. On mike, 89.8% of all
## influence mass sits within 0.30 m of its own bone and 99.94% within 0.50 m —
## the same shape on the three scans (0.4-0.7% beyond 0.30 m). A TIGHT threshold
## therefore removes real joint blends while a loose one removes only the plate-
## sized mistakes, and it is the plate-sized ones that tear: a waist vertex with
## `hand_r 0.20` sits 0.50 m from the wrist, and when the arm swings up to a grip
## it is levered through 0.5 m x 140 degrees x 0.20 of its weight.
##
## `SKIN_REL` keeps the test honest on a body where every bone is far from the
## surface (a fat torso): an influence is only stray when it is BOTH beyond this
## absolute distance and far compared with the vertex's own nearest bone.
const SKIN_ABS := 0.35
const SKIN_REL := 3.0
## Laplacian passes over the weight field after the strays are gone. Cleaning a
## SUBSET of vertices is itself a discontinuity: the cleaned patch stops following
## the arm while its neighbours keep following it, which is a new tear along the
## boundary. Measured: stripping influences with no smoothing took mike from 678
## torn edges to 795. Smoothing is a local average, so it cannot create an edge
## gap, and it turns the boundary back into a gradient.
const SKIN_SMOOTH := 4

# The Mike reconstruction has twenty bones and no facial bones at all, so there
# is nothing to drive a mouth with — the crowd scans all carry a jaw, he does
# not. Rather than swap the character the user built, a `jaw` bone is
# synthesized at load from measurements of his own face, and the lower lip is
# re-weighted onto it. Everything then flows through the same `_aim` path that
# already animates the crowd rigs, so there is one mouth mechanism, not two.
#
# The numbers are read off the mesh, not generic anatomy: mike_real.glb is
# 1.45 m tall, its head spans y 1.09..1.45, the lip seam sits at y 1.262 and the
# chin at 1.236 with the face protruding to z 0.056.
const MOUTH_HINGE := Vector3(0.0, 1.305, 0.005)   # jaw pivot, back at the cheek
const MOUTH_TIP := Vector3(0.0, 1.236, 0.055)     # jaw tip, under the lip
const MOUTH_TOP := 1.284
const MOUTH_LIP := 1.258
const MOUTH_CHIN := 1.236
const MOUTH_THROAT := 1.208
const MOUTH_HALF_W := 0.048
const MOUTH_HALF_W_END := 0.078
const MOUTH_DEPTH_BACK := -0.050
const MOUTH_DEPTH_FRONT := 0.012

# ---------------------------------------------------------------------------
#  Gait
# ---------------------------------------------------------------------------
# The leg chain is upperleg -> lowerleg -> foot, so its IK root is the
# *upperleg* joint. The old code rooted it at `hip`, which sits 0.09-0.12 m away
# from where the leg actually hangs on every rig — that alone made the standing
# pose over-extend the leg by 5-9 cm and left the feet floating.
#
# The pelvis drop ("crouch") is what buys horizontal reach. With the root at
# height vert above the ankle, a half-stride `A` is reachable iff
#     dx^2 + vert^2 + A^2 <= leg^2
# so A = sqrt(leg^2 - dx^2 - vert^2). Cadence is then DERIVED:
#     cadence (cycles/s) = speed * contact / (2 * A)
# which makes a planted foot exactly stationary. Measured before the change:
# the planted foot slid backwards at 41-51% of walking speed and 78-98% of
# running speed, and the cadence was 6.7-13.5 cycles/s (13-27 steps/s) — a
# jackhammer, not a walk.
const WALK_REF := 2.4
const RUN_REF := 5.2
## Longest half-stride, so a tall rig does not end up lunging.
const STRIDE_CAP := 0.42
## Share of the cycle a foot is planted. Below 0.5 there is flight (running);
## above it, double support (walking).
const CONTACT_WALK := 0.58
const CONTACT_RUN := 0.36
const CROUCH_WALK := 0.13
const CROUCH_RUN := 0.18
const BOB_HALF := 0.012
## How fast a gesture style change eases out. 0.13 s gives a visible crossfade
## without smearing the first beat of the new gesture.
const GESTURE_EASE := 8.0

var rig_id := "mike"
var model: Node3D
var skel: Skeleton3D
var height := 1.75

## Per-bone rest data, all in skeleton space (= rig-local).
var origin: Dictionary = {}      # name -> Vector3 rest origin
var along: Dictionary = {}       # name -> Vector3 rest "bone direction"
## Solved per side at load: the real leg segment, its lateral offset and the
## ankle's own rest height. A single hard-coded ankle height floated every
## character whose feet are modelled differently (0.080 vs 0.148 m).
var leg_geo: Dictionary = {}     # "l"/"r" -> {root, ankle, leg, thigh, shin, dx, dy}
var arm_geo: Dictionary = {}     # "l"/"r" -> {root, ua, la, len, dir}
## Where a relaxed hand hangs, per side, measured at build time so the hand
## clears this character's own hip width. See `_measure_clearance`.
var _stand_x := {"l": 0.24, "r": -0.24}

var _t := 0.0
var _phase := 0.0
var _speed := 0.0
var _speaking := false
var _jaw := 0.0
var _jaw_target := 0.0
## Distance from the jaw hinge to its tip, measured at load. The opening is
## specified as a DISTANCE the chin travels, not as an angle, because the same
## angle on a 9 cm jaw and an 11 cm jaw is a different mouth, and blending two
## direction vectors (the previous approach) produced a different angle on every
## rig: measured chin travel at full open was 31.6 mm on mike, 66.9 mm on hopper,
## 38.6 mm on carla and 54.3 mm on eleven (`probe_jaw_travel.gd`). 66.9 mm is a
## yawn. A 32 mm chin drop is at the wide end of ordinary speech and reads as a
## mouth that is talking rather than shouting, on all four bodies.
const JAW_TRAVEL := 0.032
var _jaw_len := 0.09
## Last frame's gesture targets, so a style change eases instead of jumping. The
## gesture is now chosen per LINE (Director.gesture_for), so a conversation can
## switch style every two seconds.
var _talk_prev: Dictionary = {}
## Last frame's hang targets, per side. Diagnostics only (probe_proc_hang.gd):
## it is the only way to tell "the drift is not being computed" apart from
## "the drift is computed and then the solver throws it away".
var _last_hang: Dictionary = {}
var _gesture := "explain"
var _seed := 0.0
var _lean := 0.0

## Hand targets forced from outside, in rig-local space, used by the weapon
## system: the gun is not parented to a hand bone (see weapon.gd for why), so
## instead the hands are solved TO the gun's grip points every frame.
var hold_on := false
var hold_r := Vector3.ZERO
var hold_l := Vector3.ZERO
## The held weapon's bore direction, rig-local. Used to orient the palm, so a
## hand on a grip is rotated by the gun it holds rather than by the arbitrary
## shortest arc of its own arm. See `_aim_rolled`.
var hold_roll := Vector3.ZERO
## 0 = hands free, 1 = fully on the gun. Blended so equipping does not teleport
## the arms across the chest in a single frame.
var _hold_blend := 0.0
## Shoulder pitch the upper body takes on while aiming: a hero who fires from
## completely upright reads as a mannequin holding a prop.
var aim_pitch := 0.0
## 0 = arms hanging, 1 = mid-gesture. Blended so a line change does not teleport
## the hands; measured single-frame jumps were 0.23-0.57 m before.
var _arm_blend := 0.0
## 0 = standing still (legs neutral under the body), 1 = full gait. Without this
## the phase froze wherever it happened to be when the player stopped, which left
## a foot hanging in the air through an entire conversation.
var _gait_w := 0.0
## The torso's own per-frame offset (sway / pelvis drop), in rig-local space.
## animate() adds this to every hand target, so anything the hero HOLDS has to
## receive the same offset or the grip and the gun drift apart. Measured before
## this was published: both wrists sat exactly 0.070 m below their own target on
## hopper and eleven, which is precisely `-drop * 0.9` — the gun stayed at the
## rest torso height while the hands followed the body down.
var body_shift := Vector3.ZERO
## Humanoid standard: which local bone plays which standard slot (see
## humanoid.gd). Filled at build; empty for a skeleton with no humanoid bones.
var bone_map: BoneMap
var slots: Dictionary = {}
## Finger curl plan, per side. The hands used to be paddles — three bones per
## digit that nothing ever rotated — so a hero gripping a shotgun held a flat
## hand in front of the fore-end.
var fingers: Dictionary = {}
var _curl_r := 0.0
var _curl_l := 0.0

## AAA Idle micro-movements (breathing, fidget, weight shift) and dynamic Look-At
var look_at_target := Vector3.ZERO
var look_at_weight := 0.0
var _target_look_at_weight := 0.0
var _idle_time := 0.0
var _breath_phase := 0.0
var _weight_shift_phase := 0.0

## AAA Physical Sweat and Mud Stain Simulation System
var sweat_amount := 0.0       # 0.0 (dry) to 1.0 (drenched sweat)
var mud_amount := 0.0         # 0.0 (clean) to 1.0 (covered in mud)
var in_water := false
var outfit_id := "default"    # "default", "jk_sailor", "white_tights", "casual"
var outfit_gender := "male"
var _mesh_materials: Array = []




## `model_override` exists so a caller can point a rig at a scene that is not in
## RIGS — the probe that proves a foreign bone-naming scheme animates, and later
## the "use my own model" path. Normal play never passes it.
func build(id: String, model_override: PackedScene = null) -> bool:
	rig_id = id
	var ps: PackedScene = model_override
	var path := ""
	if ps == null:
		# Drop-in replacement first: a model the user supplied under this
		# character's id wins over the shipped one. This is the whole point of the
		# unified skeleton — replacing a character must not require editing code.
		for dir in MODEL_DIRS:
			for ext in MODEL_EXTS:
				var cand := String(dir) + id + String(ext)
				if not ResourceLoader.exists(cand):
					continue
				path = cand
				ps = load(cand)
				if ps != null:
					break
			if ps != null:
				break
		if ps == null:
			path = String(RIGS.get(id, RIGS["mike"]))
			ps = load(path)
	if ps == null:
		push_error("rig model missing for " + id)
		return false
	model = ps.instantiate()
	add_child(model)
	skel = _find_skeleton(model)
	if skel == null:
		push_error("no Skeleton3D in " + id)
		return false
	# A drop-in model has no entry in HEIGHT; measure it rather than guess, or the
	# fill light, head height and camera framing all use the wrong scale.
	var shipped := String(RIGS.get(id, ""))
	height = HEIGHT.get(id, 1.75)
	if model_override != null or (path != "" and path != shipped):
		height = _measure_height()
	_seed = randf() * 10.0
	_bind_names()
	_read_rest()
	if not origin.has("jaw"):
		_install_mouth_bone()
		# The synthesized jaw changes the skeleton, so the name table has to be
		# rebuilt before the rest pass or `along["jaw"]` never gets filled and the
		# mouth silently does nothing.
		_bind_names()
		_read_rest()
	_read_mc_rest()
	_measure_jaw()
	_solve_limbs()
	_bind_humanoid()
	_measure_clearance()
	# `RIG_SKIN_REPAIR=0` disables the re-weight pass so a probe can measure the
	# same build with and without it. A fix that is never compared against its own
	# absence is only a claim — and the first three versions of this one were all
	# worse than doing nothing, which only the comparison showed.
	# DEFAULT OFF, and the default is the fix. The pass was written when the tears
	# were blamed on stray arm weights in the jeans, but the authored weights were
	# measured and are correct: `upperarm_r` owns 249 vertices spanning y 0.794-1.067
	# on a 1.45 m body, all of them on the arm, and it is `upperarm_r`'s own bone
	# that sits 3-8 cm from that flesh (`probe_arm_ownership.gd`). The tears in the
	# renders were produced by the repairs, not prevented by them:
	#
	#   repair ON   (default)  white pinpricks across hair, shoulders and jeans,
	#                          and the legs torn at the knee
	#                          (shots/_zoom/repair_ab.png, right)
	#   repair OFF             a clean figure in the same frame, same lighting
	#                          (shots/_zoom/repair_ab.png, left; noaster_body.png)
	#
	# This is the fourth version of this pass and the previous three were also
	# measured worse than doing nothing (documented at `_repair_skin_weights`). The
	# honest conclusion is that the pass cannot help: it strips a SUBSET, then
	# smooths over an index buffer that is 1082 disconnected snippets, so the
	# smoothing never crosses a seam and every edit becomes a hard weight boundary —
	# a tear. `RIG_SKIN_REPAIR=1` still enables it for testing.
	if OS.get_environment("RIG_SKIN_REPAIR") == "1":
		_repair_skin_weights_v2()
	# THE FIFTH ATTEMPT AT THE SAME CONTAMINATION, AND IT FAILED TOO.
	#
	# The hypothesis was sound: four earlier versions cut a SUBSET and left a hard
	# weight boundary, which is itself a tear, so a CONTINUOUS attenuation should
	# avoid it. Measured, it did lower the stretched-edge count (604 -> 176 on
	# mike's torso band), and that number was WRONG as a pass criterion — the
	# render came back with white slits across both trouser legs and the jacket:
	# the edits still land on the mesh's 1082 disconnected snippets, so the fade
	# is continuous in weight space and discontinuous across a seam.
	# shots/jacket/4_talk_front.png with RIG_SKIN_FADE=1 shows it plainly.
	#
	# Default OFF. `RIG_SKIN_FADE=1` still enables it for testing. The balloon
	# itself is an ASSET defect in mike_fixed.glb (hem vertices weighted to
	# lowerarm/hand at rest height) and is not fixable by editing weights from
	# this side without tearing the mesh; the correct fix is a re-export with the
	# jacket weighted to hip/spine only, which is a Blender task, not a runtime one.
	if OS.get_environment("RIG_SKIN_FADE") == "1":
		_repair_skin_weights_v2()
	_hero_light_layers()
	_add_fill_light()
	_init_sweat_and_mud()
	return true


## Strip skin influences that point at a bone nowhere near the vertex, then
## smooth the weight field so the cleaned region blends into its neighbours.
##
## THE DENIM SAIL IS THIS. `probe_tear_forensics.gd` dumped mike's worst edges at
## the weapon hold and every one of them is a JEANS vertex at hip height (rest y
## 0.54-0.78 on a 1.45 m body) carrying a stray arm influence:
##
##     upperleg_r 0.33, hip 0.29, hand_r 0.20, lowerarm_r 0.18
##
## When the arm swings up to the grip that fifth of the vertex follows the wrist
## around a 0.5 m lever and drags the trousers off the leg, which is the flat
## sheet of denim in the renders. `probe_asset_pose.gd` reproduces it by rotating
## `hand_r` alone, with no rig code at all — so it is the asset, not the animation,
## and re-weighting is the only place it can be fixed.
##
## THREE EARLIER ATTEMPTS, ALL MEASURED WORSE THAN NO REPAIR AT ALL (mike, weapon
## hold, torn edges > 2x: baseline 678):
##   (a) re-bind each bad vertex to the nearest bone's rest segment -> 812. It
##       ignores the mesh and cuts vertices loose from their own neighbourhood.
##   (b) gate on the vertex's DOMINANT bone being far -> 645, but only 346/8646
##       vertices touched: the jeans vertex's dominant bone is correct (upperleg_r
##       at 0.015 m), so the whole contaminated patch scored as clean.
##   (c) per-influence distance with a 0.12 m slack over the nearest -> 795. It
##       stripped 17466 influences including real spine/hip blends.
## The one thing all three had in common is that they edited a SUBSET and left a
## hard edge between the edited and the untouched skin. That edge is itself a
## tear, and it is why (c) — which removed the most strays — scored worst.
##
## So the stray strip is kept at a deliberately loose threshold (SKIN_ABS, which
## removes only plate-sized mistakes and never a real joint blend) and is always
## followed by SKIN_SMOOTH Laplacian passes over the whole weight field. A local
## average cannot open a gap between two vertices, so the smoothing pass makes the
## boundary a gradient instead of a cliff.
## CONTINUOUS ATTENUATION, not a strip.
##
## Four previous versions all cut a SUBSET and left a hard weight boundary
## between edited and untouched skin, and that boundary is itself a tear — which
## is why removing the MOST strays scored the WORST. This pass never sets a
## weight to zero abruptly: it scales each influence by a smoothstep of how far
## the influencing bone is from the vertex, relative to the nearest bone, so a
## stray at 0.4 m fades out over the same range a real joint blend fades in. Two
## vertices one edge apart therefore get nearly the same result, which is exactly
## what the hard strip could not guarantee.
##
## What it targets, measured: mike's jacket hem and hip vertices carry
## `lowerarm_l 0.26 hand_l 0.24 upperarm_l 0.17` (rest y 0.72-0.86 on a 1.45 m
## body). When a gesture raises that arm, a quarter of the hem follows the wrist
## around a 0.5 m lever and the jacket balloons out around the hands — the single
## most obvious defect left in the talking renders. It is inert at idle, which is
## why the first three stages of `probe_jacket.gd` all look clean.
func _repair_skin_weights_v2() -> void:
	var n := skel.get_bone_count()
	var seg_a := PackedVector3Array()
	var seg_b := PackedVector3Array()
	seg_a.resize(n)
	seg_b.resize(n)
	for i in n:
		var rt := skel.get_bone_global_rest(i).origin
		seg_a[i] = rt
		seg_b[i] = rt
	for i in n:
		for c in n:
			if skel.get_bone_parent(c) == i:
				seg_b[i] = skel.get_bone_global_rest(c).origin
				break
	var meshes: Array = []
	_collect_meshes(model, meshes)
	var stripped := 0
	var smoothed := 0
	for mi in meshes:
		var m: MeshInstance3D = mi
		if m.mesh == null or m.skin == null:
			continue
		var arr: Array = m.mesh.surface_get_arrays(0)
		var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
		var nv := verts.size()
		if nv == 0:
			continue
		var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
		var weights: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
		var idx: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
		if bones.size() < nv * 4 or weights.size() < nv * 4:
			continue
		# Only bones this skin can bind to. A rig whose mouth bone was synthesized
		# has one MORE skeleton bone than the mesh has bind poses (mike: 22 bones,
		# 21 binds); binding to the extra index is "Index p_index = 21 is out of
		# bounds" every frame with the vertex collapsed to the origin.
		var usable := mini(n, m.skin.get_bind_count())

		# --- 1. continuously attenuate far influences -------------------------
		var d := PackedFloat32Array()
		d.resize(usable)
		for v in nv:
			var p := verts[v]
			var dmin := INF
			for b in usable:
				var db := _seg_dist(p, seg_a[b], seg_b[b])
				d[b] = db
				dmin = minf(dmin, db)
			if dmin >= SKIN_ABS:
				continue
			# Attenuate by DISTANCE, never by identity. A bone whose rest segment
			# is within `dmin * SKIN_REL` keeps full weight; beyond that its share
			# falls off smoothly to zero over a further `SKIN_ABS` of distance. No
			# vertex is ever cut, so no hard boundary can form.
			var changed := false
			var keep := PackedFloat32Array()
			keep.resize(4)
			var tot := 0.0
			for k in 4:
				var bi := int(bones[v * 4 + k])
				var w := float(weights[v * 4 + k])
				keep[k] = 0.0
				if w <= 0.0:
					continue
				if bi < 0 or bi >= usable:
					changed = true
					stripped += 1
					continue
				var near := dmin * SKIN_REL
				var extra := d[bi] - near
				if extra > 0.0:
					# smoothstep(0 -> SKIN_ABS) on the excess distance
					var u := clampf(extra / SKIN_ABS, 0.0, 1.0)
					var att := 1.0 - (u * u * (3.0 - 2.0 * u))
					if att < 1.0:
						changed = true
						stripped += 1
					w *= att
				keep[k] = w
				tot += w
			if not changed:
				continue
			if tot < 1e-4:
				# Nothing left: fall back to its own nearest bone at full weight,
				# rather than write an unweighted vertex (which Godot renders
				# collapsed at the skeleton origin).
				for k in 4:
					bones[v * 4 + k] = 0
					weights[v * 4 + k] = 0.0
				var best := 0
				var bd := INF
				for b in usable:
					if d[b] < bd:
						bd = d[b]
						best = b
				bones[v * 4] = best
				weights[v * 4] = 1.0
				continue
			for k in 4:
				weights[v * 4 + k] = keep[k] / tot

		# --- 2. smooth the weight field over the mesh's own edges -------------
		if stripped == 0:
			continue
		var nb := {}
		var i := 0
		while i + 2 < idx.size():
			for pr in [[idx[i], idx[i + 1]], [idx[i + 1], idx[i + 2]],
					[idx[i + 2], idx[i]]]:
				var a := int(pr[0])
				var b := int(pr[1])
				if a < 0 or b < 0 or a >= nv or b >= nv or a == b:
					continue
				if not nb.has(a):
					nb[a] = []
				if not nb.has(b):
					nb[b] = []
				(nb[a] as Array).append(b)
				(nb[b] as Array).append(a)
			i += 3
		# Dense per-bone weight field, then blur and renormalise. Dense because the
		# four slots a vertex has are NOT the four slots its neighbour has, and a
		# slot-wise average would mix bone 7's weight into bone 12's.
		var field := PackedFloat32Array()
		field.resize(nv * usable)
		for v in nv:
			for k in 4:
				var bi := int(bones[v * 4 + k])
				var w := float(weights[v * 4 + k])
				if w > 0.0 and bi >= 0 and bi < usable:
					field[v * usable + bi] += w
		var tmp := PackedFloat32Array()
		for pass_i in SKIN_SMOOTH:
			tmp = field.duplicate()
			for v in nv:
				var adj: Array = nb.get(v, [])
				if adj.is_empty():
					continue
				var base := v * usable
				for j in usable:
					var acc := field[base + j]
					for a in adj:
						acc += field[int(a) * usable + j]
					# A vertex whose own weight for this bone is already dominant
					# keeps it. Without this the mouth went slack: the lower lip's
					# jaw weight (which `_install_mouth_bone` sets to 1.0 on the lip
					# line and ramps away from it) was averaged down against
					# neighbours at 0, and the lips stopped closing.
					if field[base + j] > 0.75:
						tmp[base + j] = field[base + j]
					else:
						tmp[base + j] = acc / float(adj.size() + 1)
			field = tmp
		# Back to four slots per vertex, renormalised to exactly 1.
		for v in nv:
			var base := v * usable
			var top := PackedInt32Array()
			var topw := PackedFloat32Array()
			top.resize(4)
			topw.resize(4)
			var tot := 0.0
			for j in usable:
				var w := field[base + j]
				if w <= 1e-6:
					continue
				for s in 4:
					if w > topw[s]:
						for t in range(3, s, -1):
							topw[t] = topw[t - 1]
							top[t] = top[t - 1]
						topw[s] = w
						top[s] = j
						break
				tot += w
			if tot <= 0.0:
				continue
			var ksum := 0.0
			for s in 4:
				ksum += topw[s]
			for s in 4:
				bones[v * 4 + s] = top[s]
				weights[v * 4 + s] = topw[s] / maxf(ksum, 1e-9)
			smoothed += 1
		arr[Mesh.ARRAY_BONES] = bones
		arr[Mesh.ARRAY_WEIGHTS] = weights
		var new_mesh := ArrayMesh.new()
		for s in m.mesh.get_surface_count():
			if s == 0:
				new_mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
			else:
				new_mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES,
					m.mesh.surface_get_arrays(s))
		# Materials live on the original mesh; carry them over or the repaired
		# body renders untextured.
		for s in m.mesh.get_surface_count():
			if s < m.get_surface_override_material_count() \
					and m.get_surface_override_material(s) != null:
				new_mesh.surface_set_material(s, m.get_surface_override_material(s))
			elif m.mesh.surface_get_material(s) != null:
				new_mesh.surface_set_material(s, m.mesh.surface_get_material(s))
		m.mesh = new_mesh
	if stripped > 0:
		print("rig %s skin repair: stripped %d influences, smoothed %d verts" % [
			rig_id, stripped, smoothed])


## Lift the character's own albedo out of the dark, without touching the town.
##
## SUPERSEDED by `_hero_light_layers`. Kept as a record of the measurement, not
## called: an albedo-scaled emission does make the figure readable, but because the
## face and the shirt are BRIGHT in the map and the jacket is dark, adding a flat
## fraction of the map washes the face to grey while leaving the jacket dark
## (shots/_zoom/litab5.png). Emission cannot separate "dark cloth that should stay
## dark" from "bright face that should stay bright" — the lighting has to, which is
## what the layer mask does.
const ALBEDO_LIFT := 0.22


## Every character renders on the default visual layer AND on a private one, so a
## lamp can be aimed at the cast without hitting the street.
##
## The problem this solves, measured: the sun sits at (-52, 38, 0) and the follow
## camera looks at the hero's front, so the side facing the lens is the side in
## shadow. mike's albedo is 73% below 0.15 luminance, so with sky-ambient 0.50 that
## face renders black (shots/_zoom/litab.png). A fill lamp fixes it, but at the
## energy needed (2.6+) it also put a white pool on the pavement behind him
## (shots/_zoom/onoff.png), because every OmniLight in the scene reaches the ground.
##
## `light_cull_mask` is the mechanism the engine provides for exactly this split.
## The character is added to layer 11; the fill lamp's mask is set to that layer
## alone. The sun still lights both, since the character keeps layer 1, and the
## fill can then be as strong as the shot needs with nothing else in the world
## changing.
const HERO_LAYER := 10          # 0-based; visual layer 11
const HERO_LIGHT_MASK := 1 << HERO_LAYER


func _hero_light_layers() -> void:
	var meshes: Array = []
	_collect_meshes(model, meshes)
	for mi in meshes:
		var m: MeshInstance3D = mi
		m.layers = m.layers | HERO_LIGHT_MASK


## Distance from a point to a bone's own rest segment (cap, not infinite line).
func _seg_dist(p: Vector3, a: Vector3, b: Vector3) -> float:
	var ab := b - a
	var l2 := ab.length_squared()
	if l2 < 1e-9:
		return p.distance_to(a)
	var t := clampf((p - a).dot(ab) / l2, 0.0, 1.0)
	return p.distance_to(a + ab * t)


func _collect_meshes(n: Node, out: Array) -> void:
	if n is MeshInstance3D:
		out.append(n)
	for c in n.get_children():
		_collect_meshes(c, out)


## Every vertex of the skinned body in REST skeleton space.
##
## Sampled, not exhaustive: a 40 k-vertex scan is already far denser than the
## 3 cm the caller needs, and the build runs on every hero swap. The arm bones
## are skipped entirely so that a T-pose arm lying along the X axis cannot be
## mistaken for the body's own width — that is the one measurement that would
## defeat `_measure_clearance` and push the hands out to the fingertips.
func _rest_silhouette() -> Array:
	var out: Array = []
	if skel == null:
		return out
	# WHITELIST the torso, do not blacklist the arms. A blacklist has to name
	# every arm bone — including `upperarm_twist_l`, `lowerarm_twist_r` and all
	# twenty finger bones — and a single miss leaves a T-posed arm candidate in
	# the sample. That is what happened: the first version measured hopper's
	# body half-width as 0.602 m, which is his fingertip, and sent the hands out
	# to x=0.57.
	var keep: Array = []
	for nm in ["hip", "spine_01", "spine_02", "spine_03", "root"]:
		var i := skel.find_bone(_bn(nm))
		if i >= 0:
			keep.append(i)
	if keep.is_empty():
		return out
	var meshes: Array = []
	_collect_meshes(model, meshes)
	for m in meshes:
		var mi: MeshInstance3D = m
		if mi.mesh == null or mi.skin == null:
			continue
		for s in mi.mesh.get_surface_count():
			var arr: Array = mi.mesh.surface_get_arrays(s)
			if arr.size() <= Mesh.ARRAY_VERTEX:
				continue
			var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
			if verts.is_empty():
				continue
			if arr.size() <= Mesh.ARRAY_BONES or arr[Mesh.ARRAY_BONES] == null:
				# Unskinned surface: its vertices are already in mesh space, which
				# for every model here is the same space the skeleton rests in.
				for v in range(0, verts.size(), 4):
					out.append(verts[v])
				continue
			var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
			var wts: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
			var nb := mi.skin.get_bind_count()
			var step := maxi(1, verts.size() / 12000)
			for v in range(0, verts.size(), step):
				var acc := Vector3.ZERO
				var ws := 0.0
				var torso_w := 0.0
				for k in 4:
					var bi := int(bones[v * 4 + k])
					var w := float(wts[v * 4 + k])
					if w <= 0.0 or bi < 0 or bi >= nb or bi >= skel.get_bone_count():
						continue
					if keep.has(bi):
						torso_w += w
					acc += (skel.get_bone_global_rest(bi) * mi.skin.get_bind_pose(bi)) * verts[v] * w
					ws += w
				# Keep only vertices the TORSO drives. Anything whose dominant
				# influence is not a torso bone may belong to a limb, and a limb
				# in a T-pose lies along X — exactly the axis being measured.
				if ws <= 1e-5 or torso_w / ws < 0.6:
					continue
				out.append(acc / ws)
	return out


func _read_mc_rest() -> void:
	_mc_rest_local.clear()
	for i in skel.get_bone_count():
		_mc_rest_local.append(skel.get_bone_rest(i).basis.get_rotation_quaternion())


## Project name -> this model's actual bone name.
##
## Everywhere else in this file the animation is written against fixed project
## names: `hand_l`, `upperarm_r`, `spine_03`. That vocabulary used to work only
## because all three adult scans happen to be exported with exactly those names.
## Any other rig — a Mixamo character, an Unreal mannequin, a web-generated
## model, the 20-bone Mike reconstruction — would have produced a rig that built
## successfully and then animated nothing, with no error anywhere.
##
## `Humanoid.project_map` resolves each project name through the humanoid
## standard: local name -> standard slot -> project name. So `mixamorig:RightHand`
## answers to `hand_r` and the animation code stays as it is.
var bone_names: Dictionary = {}


func _bind_names() -> void:
	bone_names = Humanoid.project_map(skel) if skel != null else {}


## The model's own name for a project bone, falling back to the literal name for
## skeletons we could not map (the bones that exist keep working).
func _bn(n: String) -> String:
	return String(bone_names.get(n, n))


## Map this skeleton onto the engine's humanoid standard and build the finger
## curl plan. Every rig is mapped by the same alias table, so `LeftHand` is
## LeftHand on the 1.45 m reconstruction and on the 1.86 m photogrammetry scan
## alike — the animation code no longer has to know which character it is
## driving. Measured: mike 20/56 slots (no fingers, no face bones), soldier
## 23/56, demogorgon 22/56, the three scans 56/56.
func _bind_humanoid() -> void:
	slots = Humanoid.resolve(skel)
	bone_map = Humanoid.bone_map(skel)
	fingers = Humanoid.curl_plan(skel)
	# Report the names that MATTER — the ones the IK actually drives — rather
	# than only the coverage fraction. A rig could in principle score 56/56 on
	# fingers and still have no `upperarm_l` if the alias table were wrong, and
	# the old line would have called that healthy.
	var driven := ["hip", "spine_03", "neck", "head", "upperarm_l", "lowerarm_l",
		"hand_l", "upperarm_r", "lowerarm_r", "hand_r", "upperleg_l", "lowerleg_l",
		"foot_l", "upperleg_r", "lowerleg_r", "foot_r"]
	var have := 0
	var renamed := 0
	for n in driven:
		if not origin.has(n):
			continue
		have += 1
		if _bn(n) != n:
			renamed += 1
	print("rig %s skeleton bones=%d humanoid=%s fingers=%d sides driven=%d/%d remapped=%d" % [
		rig_id, skel.get_bone_count(), Humanoid.coverage(skel), fingers.size(),
		have, driven.size(), renamed])


## A soft light that travels with the hero.
##
## Measured on the shipped texture: mike_real's albedo is 73.4% below 0.15
## luminance — it is a black hoodie and dark jeans, and the map's sun plus a
## 0.62 ambient left the whole figure as a silhouette with white shoes. That is
## a readability problem in every frame where the character is on screen, which
## is all of them, so the fix belongs on the character rather than on the town's
## exposure. A short-range OmniLight under the rig brightens only what it is
## attached to, from the camera's side, without touching the street or the
## neighbours.
## The lamp itself, so the cutscene can steer it. See `place_fill_light`.
var fill_light: OmniLight3D


func _add_fill_light() -> void:
	var fill := OmniLight3D.new()
	fill.name = "HeroFill"
	fill.light_energy = 1.5
	fill.light_color = Color(1.0, 0.97, 0.92)
	fill.omni_range = 3.2
	fill.omni_attenuation = 1.4
	fill.shadow_enabled = false
	# THE WHITE PINPRICKS WERE THIS LAMP, measured with `probe_specks.gd`:
	#   as shipped          bright pixels 13551
	#   lamp specular = 0   bright pixels 13474
	#   lamp off            bright pixels     0
	# So it is neither the sun nor the geometry, and not the specular term either —
	# killing `light_specular` alone changes nothing. What it is: the lamp stood
	# 1.15 m from the chest of a 1.45 m figure, i.e. almost against the surface, so
	# it raked the body at a grazing angle, and on a scan whose facets point every
	# which way each illuminated facet edge landed as one white pixel.
	#
	# A SpotLight was tried instead and reached the body so weakly that energy 8.0
	# moved 107 pixels out of 108000 — a spot cone from 2 m away is simply too dim
	# to lift this albedo, so the omnidirectional lamp is the right instrument and
	# the fix is DISTANCE: 2.05 m out instead of 1.15 m puts the same energy on the
	# surface at a normal angle instead of a grazing one.
	var lamp := OmniLight3D.new()
	lamp.name = "HeroFill"
	lamp.light_energy = 3.2
	lamp.light_color = Color(1.0, 0.97, 0.92)
	lamp.omni_range = 5.2
	lamp.omni_attenuation = 0.9
	lamp.light_specular = 0.0
	lamp.shadow_enabled = false
	# ONLY the cast. Without this the same lamp puts a white pool on the pavement
	# behind the hero, which is the constraint that kept the energy too low to lift
	# him out of black in the first place (shots/_zoom/onoff.png).
	lamp.light_cull_mask = HERO_LIGHT_MASK
	# Chest height on the rig's LOCAL -Z. The rig's face is local +Z and the
	# follow camera sits behind the hero, so local -Z is always the side the
	# player is looking at — it stays correct as the hero turns, which a world
	# offset would not. (First attempt used +Z: the light ended up behind the
	# model, hidden from the camera, and the figure stayed a silhouette.)
	lamp.position = Vector3(0.0, height * 0.66, -2.05)
	add_child(lamp)
	fill_light = lamp


## Put the fill on the camera's side of this character, or switch it off.
##
## The lamp was fixed to the rig's local -Z, which is correct for the follow
## camera (always behind the hero) and wrong for every cutscene: an
## over-the-shoulder lens stands BESIDE the pair, so a lamp 1.15 m out along the
## hero's own back axis ends up between the lens and whoever is being
## photographed. Measured on m02's ots shot: a hard-edged bright fan on the
## ground behind the pair and a flat white foreground figure — the captured GIF
## shows both. It is also 1.5 energy at 3.2 m range, which lights the street.
##
## `from` is the lens's world position; the lamp is placed on the segment from
## this character toward the lens, and turned OFF when that segment is longer
## than the lamp can usefully cover, because an off-camera lamp is only ever a
## stray hotspot.
func place_fill_light(from: Vector3) -> void:
	if fill_light == null:
		return
	var to := from - global_position
	to.y = 0.0
	var d := to.length()
	if d < 0.05 or d > fill_light.omni_range * 1.6:
		fill_light.visible = false
		return
	fill_light.visible = true
	# 2.05 m out, matching `_add_fill_light`: at 1.15 m the light raked the body and
	# every facet edge burned white.
	#
	# WORLD DIRECTION INTO A LOCAL POSITION WAS THE BUG. `to` is a world-space
	# vector (camera minus this node), but `fill_light.position` is the rig's
	# LOCAL space, and the rig is rotated 180 degrees about Y on every scan here
	# (`skel.global_transform.basis.z == (0, 0, -1)`). Writing the world vector
	# into the local slot mirrored the lamp to the opposite side: measured with
	# `probe_face_normals.gd`, a camera placed on the face side left the lamp at
	# world +Z while the face points world -Z, i.e. the lamp was behind the head.
	# Consequences measured on the shipped build: raising the lamp's energy from
	# 3.2 to 18 and its range from 5.2 to 12 changed the face luminance by
	# nothing (0.0685 -> 0.0685), while ambient alone lifted it to 0.6291 — the
	# lamp was lighting the back of the skull.
	#
	# Converting the direction into the rig's own basis keeps the intent (the
	# lamp follows the character's facing) and puts it on the camera's side.
	var dir_local: Vector3 = global_transform.basis.inverse() * to.normalized()
	fill_light.position = Vector3(0.0, height * 0.66, 0.0) + dir_local * 2.05


## Read each limb chain's real geometry once, so the animation never has to
## guess a length or an offset. Everything downstream is derived from these
## numbers instead of from constants tuned on one character.
## How far the chin sits from the jaw hinge, in metres.
##
## `_solve_jaw` converts a wanted chin travel into a rotation, and the conversion
## needs this length. The crowd rigs' `jaw` bone runs hinge-to-tip through an
## explicit `jaw_end`, so that distance IS the lever; mike's synthesized jaw is
## built from MOUTH_HINGE and MOUTH_TIP, which is the same thing. Measured, not
## assumed, because a hard-coded 0.09 m would have opened a 0.11 m jaw too little
## and a 0.07 m jaw too far.
func _measure_jaw() -> void:
	var j := skel.find_bone(_bn("jaw"))
	if j < 0:
		return
	var e := skel.find_bone("jaw_end")
	if e >= 0:
		var d := skel.get_bone_global_rest(e).origin.distance_to(
			skel.get_bone_global_rest(j).origin)
		if d > 0.02:
			_jaw_len = d
			return
	_jaw_len = MOUTH_HINGE.distance_to(MOUTH_TIP)


## How far out from the body the arms must hang, per side.
##
## A relaxed arm hangs DOWN and slightly OUT; this rig made it hang down and
## slightly IN. `hang[side] = Vector3(side_x, ...)` with `side_x = sh.x * 0.94`
## pulls the wrist 6% toward the body's centre line, and the shoulder is already
## closer to that line than the hip is wide:
##
##   hopper   shoulder |x| 0.166   wrist |x| 0.156   body |x| at that height 0.217
##   carla    shoulder |x| 0.158   wrist |x| 0.149   body |x|               0.187
##   eleven   shoulder |x| 0.172   wrist |x| 0.162   body |x|               0.202
##
## So the hand and the cuff after it were 4.6-6.1 cm INSIDE the trouser
## silhouette, and `shots/fillsweep/hopper_a_0.25.png` shows the result: both
## sleeves stop in a hem at the hip with no hand anywhere below it, on all four
## characters.
##
## The clearance is measured from the skinned mesh, not assumed, because the
## body's own half-width differs by 3 cm between these four scans — an offset
## tuned on one would bury the hand on another. Measured at REST, where the arms
## are straight out to the sides and cannot contribute to the reading.
func _measure_clearance() -> void:
	var pts := _rest_silhouette()
	if pts.is_empty():
		return
	var pad := 0.030
	for side in ["l", "r"]:
		var g: Dictionary = arm_geo.get(side, {})
		if g.is_empty():
			continue
		var sh: Vector3 = g["root"]
		var arm_len: float = float(g["len"])
		var sgn := 1.0 if side == "l" else -1.0
		var half_hand: float = float(g.get("palm", 0.09)) * 0.45
		# THE SCAN HAS TO COVER THE HEIGHT THE WRIST ACTUALLY LANDS AT.
		#
		# This used to scan [sh.y - arm_len, sh.y] — on mike that is 0.909-1.237 m,
		# which is the WAIST. The hanging wrist then solves to y ~0.92, i.e. the
		# HIPS, where the body is 8.6 cm wider than anywhere in the scanned band
		# (`probe_body_bands.gd`: 0.186 m at y 0.869-0.889 against the band's
		# 0.101 m). So the clearance was measured against the narrowest part of the
		# torso and applied at the widest part of the pelvis, and the hand spent
		# the whole game inside the trouser — the hands-in-pockets complaint, in
		# its literal form.
		#
		# Two passes. The first estimates where a straight-hanging wrist lands,
		# scanning a generous band around it; the second offsets the wrist by the
		# new target and re-scans at the height that actually results, because
		# moving the hand outward also raises it slightly (the same arm length
		# covers less vertical drop).
		var est_y: float = sh.y - arm_len
		var target := 0.0
		for pass_i in 3:
			# Wider than the wrist's arrival window on purpose: the forearm leans
			# in toward the thigh, so the widest point between elbow and wrist is
			# what the hand has to clear.
			var y_lo: float = est_y - 0.10
			var y_hi: float = sh.y - arm_len * 0.55
			var widest := 0.0
			for p in pts:
				var v: Vector3 = p as Vector3
				if v.y < y_lo or v.y > y_hi:
					continue
				var px: float = v.x * sgn
				if px > widest:
					widest = px
			if widest > 0.02:
				# The wrist target is the OUTERMOST point the solver will aim at,
				# so it has to clear the body by the hand's own half-thickness or
				# the fingers still intersect the trouser.
				target = widest + pad + half_hand
				# Re-derive the height this target implies, so pass 2 scans where
				# the hand will really be.
				var lateral: float = target - sh.x
				var want: float = maxf(arm_len, float(g["ua"]) + float(g["la"])) * 0.985
				var drop2: float = want * want - lateral * lateral
				var reach: float = sqrt(maxf(drop2, 0.0001))
				est_y = sh.y - reach
			else:
				# Nothing in the band: this rig's arm clears the body by geometry,
				# so keep the shoulder's own sideways offset rather than 0.
				target = absf(sh.x)
		_stand_x[side] = sgn * target
	# Clamp lateral offset so arms remain symmetric and natural (e.g. Mike's jacket pocket flap)
	if _stand_x.has("l") and _stand_x.has("r"):
		var max_lat := minf(absf(float(_stand_x["l"])), absf(float(_stand_x["r"])))
		_stand_x["l"] = max_lat
		_stand_x["r"] = -max_lat


func _solve_limbs() -> void:
	for side in ["l", "r"]:
		var up: String = "upperleg_" + String(side)
		var lo: String = "lowerleg_" + String(side)
		var ft: String = "foot_" + String(side)
		if origin.has(up) and origin.has(ft):
			var root_o: Vector3 = origin[up]
			var ankle_o: Vector3 = origin[ft]
			var thigh: float = _bone_len(up)
			# THE SHIN IS THE KNEE-TO-ANKLE DISTANCE, NOT THE HIP-TO-KNEE ONE.
			#
			# This used to be `(lo_o - root_o).length()` — the vector from the
			# UPPERLEG joint to the LOWERLEG joint, which is the THIGH. So both IK
			# segments were handed the same 0.4799 m while the real shin is 0.3651 m
			# (`probe_leg_chain.gd`: upperleg y 0.654, lowerleg y 0.174, foot y
			# -0.191). A 0.115 m overlong second segment lands the knee in the wrong
			# place: measured after a single animate() tick, the lowerleg joint
			# moved 0.2890 m and the knee-to-ankle segment stretched from 0.3651 m
			# to 0.4799 m, a ratio of 1.31 — which is the shin tear reported as
			# "200 edges stretched >2x" on the ankle, 178 of them between two
			# vertices dominated by `lowerleg` on a 17 mm edge
			# (`probe_body_stage.gd`). It is a startup bug, not a walking one: the
			# count is 0 after build() and after a bone reset and 200 after ONE tick
			# at speed 0.
			var shin: float = 0.0
			if origin.has(lo):
				var lo_o: Vector3 = origin[lo]
				shin = (ankle_o - lo_o).length()
			# leg = the straight-line root-to-ankle length, which is what the IK
			# solver's l1+l2 must match, not thigh+shin: the knee is already bent
			# slightly at rest on every scan.
			var leg := (ankle_o - root_o).length()
			if leg < 0.05:
				leg = thigh + shin
			leg_geo[side] = {
				"root": root_o, "ankle": ankle_o, "thigh": thigh, "shin": shin,
				"leg": leg, "dx": ankle_o.x - root_o.x, "dy": root_o.y - ankle_o.y,
			}
		var ua: String = "upperarm_" + String(side)
		var la: String = "lowerarm_" + String(side)
		var hd: String = "hand_" + String(side)
		if origin.has(ua) and origin.has(hd):
			var a_root: Vector3 = origin[ua]
			var a_end: Vector3 = origin[hd]
			var la_len := 0.0
			if origin.has(la):
				var la_o: Vector3 = origin[la]
				la_len = (a_end - la_o).length()
			# The hand bone is the WRIST, and the palm and fingers extend
			# forward from it. Solving a grip point straight onto the wrist
			# therefore buries the whole hand under the gun instead of wrapping
			# it — measured on the render, the wrists sat exactly on the
			# published grip and the hands still read as hanging below the
			# barrel. So the palm length is cached too, and the grip target is
			# pulled back along the arm by that much.
			# Read the knuckle from the SKELETON, not from `origin`. `origin` is
			# populated only from the 25-name whitelist in `_read_rest`, which
			# contains no `middle_01_*` — so `origin.has(knuckle)` was always false
			# and `palm` was always the 0.09 fallback. Measured real palm lengths:
			# hopper 0.1005 l / 0.0992 r, carla 0.0799 / 0.0810, so the support
			# hand was parked ~1 cm off the grip, in opposite directions per rig.
			var palm := 0.09
			var ki := skel.find_bone(_bn("middle_01_" + String(side)))
			if ki >= 0:
				var pv: Vector3 = skel.get_bone_global_rest(ki).origin - a_end
				if pv.length() > 0.02:
					palm = pv.length()
			var sgn_side := 1.0 if side == "l" else -1.0
			var wrist_inward := (a_end.x - a_root.x) * sgn_side < -0.01
			arm_geo[side] = {
				"root": a_root,
				"ua": _bone_len(ua),
				"la": la_len,
				"len": (a_end - a_root).length(),
				"palm": palm,
				"rest_wrist": a_end,
				"pocket": wrist_inward,
			}


## How far the leg can swing forward/back while the pelvis sits `crouch` lower
## than its rest height.
func _half_stride(side: String, crouch: float) -> float:
	var g: Dictionary = leg_geo.get(side, {})
	if g.is_empty():
		return 0.20
	var leg: float = g["leg"]
	var dx: float = g["dx"]
	var vert: float = float(g["dy"]) - crouch
	var sq := leg * leg - dx * dx - vert * vert
	return minf(sqrt(maxf(sq, 0.0004)), STRIDE_CAP)


func _find_skeleton(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _find_skeleton(c)
		if r:
			return r
	return null


func _find_mesh_instance(n: Node) -> MeshInstance3D:
	if n is MeshInstance3D:
		return n
	for c in n.get_children():
		var r := _find_mesh_instance(c)
		if r:
			return r
	return null


## How tall the model actually stands, measured from the skeleton's rest pose.
##
## A character loaded with `build(id, other_scene)` has no entry in HEIGHT, and
## every downstream number — the fill light's height, the head position, the
## camera's eye line — is derived from it. Guessing 1.75 for a 2.4 m creature
## puts the camera inside its chest.
func _measure_height() -> float:
	# Measure the MESH, not the bones. Bone origins stop at the ankle and the
	# crown, and the ratio between their span and the real height is a property
	# of the rig, not a constant — measured on the shipped scans it gave 2.11 m
	# for a 1.86 m character (13% over), which would put the camera inside the
	# chest on any tall foreign model. The mesh's own bounding box cannot be off.
	var mi := _find_mesh_instance(model)
	if mi != null and mi.mesh != null:
		var h: float = mi.get_aabb().size.y
		if h > 0.3:
			return h
	if skel == null:
		return 1.75
	var lo := INF
	var hi := -INF
	for i in skel.get_bone_count():
		var y: float = skel.get_bone_global_rest(i).origin.y
		lo = minf(lo, y)
		hi = maxf(hi, y)
	if hi <= lo:
		return 1.75
	# Bones reach the ankle and the crown, not the sole and the hairline; this
	# last-resort ratio was measured on mike_fixed (bones 0.09..1.36 for a 1.45 m
	# mesh).
	return (hi - lo) / 0.876


# ---------------------------------------------------------------------------
#  Mouth for rigs with no jaw bone
# ---------------------------------------------------------------------------

## Give a jaw-less rig a working jaw: add the bone to its skeleton, add the
## matching skin bind by name, and move the lower lip's weight onto it.
##
## A blend shape was tried first and abandoned: a hand-built skinned blend shape
## made the whole body disappear as the weight rose, because the mesh's bone
## arrays are part of the blended surface too. Bones have no such problem, and
## this way the mouth is driven by exactly the same code as every other rig.
func _install_mouth_bone() -> void:
	var mi := _find_mesh_instance(model)
	if mi == null or mi.mesh == null or mi.skin == null:
		return
	var head_idx := skel.find_bone(_bn("head"))
	if head_idx < 0:
		return

	# Bone hierarchy: head -> jaw -> jaw_end. The end bone exists purely so that
	# `_read_rest` can derive the jaw's direction the same way it does for the
	# imported rigs ("toward my child"); without it the jaw inherits the head's
	# up axis and opening would flip it 180 degrees.
	var jaw_idx := skel.add_bone("jaw")
	skel.set_bone_parent(jaw_idx, head_idx)
	var head_rest := skel.get_bone_global_rest(head_idx)
	skel.set_bone_rest(jaw_idx, head_rest.affine_inverse() * Transform3D(Basis(), MOUTH_HINGE))
	var je_idx := skel.add_bone("jaw_end")
	skel.set_bone_parent(je_idx, jaw_idx)
	skel.set_bone_rest(je_idx, Transform3D(Basis(), MOUTH_TIP - MOUTH_HINGE))
	# A bone added at runtime starts with an identity *pose*, not its rest. Left
	# alone, jaw_end collapses onto the hinge and every child of the jaw renders
	# at the pivot. Reset once so the added bones sit where their rests say.
	skel.reset_bone_poses()

	# Skin: bound by name, like the imported binds. Duplicated first so that a
	# second Mike in the same scene does not append the bind twice.
	var skin: Skin = mi.skin.duplicate()
	# The skin's bind is named after the MODEL's bone, not the project's, so the
	# lookup has to go through `_bn`. With the literal "head" a rig whose skull is
	# called `mixamorig:Head` found no bind, returned early, and shipped with a
	# jaw bone nothing was weighted to.
	var old_head_bind := -1
	for b in skin.get_bind_count():
		if String(skin.get_bind_name(b)) == _bn("head"):
			old_head_bind = b
			break
	if old_head_bind < 0:
		return
	# The bind is the inverse of the bone's rest in mesh space; adding it by name
	# makes the jaw resolve to bone 20 (the slot `add_bone` just filled).
	skin.add_bind(-1, Transform3D(Basis(), -MOUTH_HINGE))
	var jaw_bind := skin.get_bind_count() - 1
	skin.set_bind_name(jaw_bind, "jaw")
	skin.set_bind_bone(jaw_bind, jaw_idx)
	mi.skin = skin

	# Rebuild the surface with the lower lip weighted onto the new bind.
	#
	# The weights MUST still sum to one. Godot's skinning is a weighted sum of
	# (pose * bind * v), so a vertex whose weights total 0.95 lands 5% of its
	# distance from the origin short — on a 1.3 m tall mesh that is 7 cm, which is
	# exactly the face-collapse seen when the first attempt simply overwrote the
	# fourth influence to make room for the jaw. So the smallest of the four
	# influences is the one replaced, and it keeps its own share:
	#   slot_min.weight = m + (1 - m) * w_min,   every other slot *= (1 - m)
	# which totals (1 - m) + m = 1.
	var src: Mesh = mi.mesh
	var out := ArrayMesh.new()
	for si in src.get_surface_count():
		var arr := src.surface_get_arrays(si)
		var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
		var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
		var weights: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
		if bones.size() < verts.size() * 4 or weights.size() < verts.size() * 4:
			out.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
			continue
		for vi in verts.size():
			var m := 0.0
			var head_slot := -1
			var w_head := 0.0
			for k in 4:
				if bones[vi * 4 + k] == old_head_bind:
					w_head += weights[vi * 4 + k]
					if head_slot < 0:
						head_slot = k
			if head_slot < 0 or w_head < 0.35:
				continue
			m = _mouth_weight(verts[vi])
			if m <= 0.0001:
				continue
			# Replace the weakest influence, scaling the other three down by the
			# same factor and handing the replaced one its own scaled share plus
			# the jaw's. The four weights still total exactly one.
			var weak := 0
			for k in [1, 2, 3]:
				if weights[vi * 4 + k] < weights[vi * 4 + weak]:
					weak = k
			var keep := 1.0 - m
			for k in 4:
				weights[vi * 4 + k] *= keep
			weights[vi * 4 + weak] += m
			bones[vi * 4 + weak] = jaw_bind
		arr[Mesh.ARRAY_BONES] = bones
		arr[Mesh.ARRAY_WEIGHTS] = weights
		out.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, arr)
		out.surface_set_material(si, src.surface_get_material(si))
	mi.mesh = out


## How much a vertex belongs to the moving jaw, 0..1. Two ramps — one vertical
## from the upper lip to the mouth line, one vertical again from the chin down to
## the neck — and a lateral falloff that fades out at the cheeks. Vertices on the
## back of the head are excluded entirely so the skull keeps its shape.
func _mouth_weight(v: Vector3) -> float:
	var wy := 0.0
	if v.y <= MOUTH_LIP and v.y >= MOUTH_CHIN:
		wy = 1.0
	elif v.y > MOUTH_LIP:
		wy = clampf((MOUTH_TOP - v.y) / (MOUTH_TOP - MOUTH_LIP), 0.0, 1.0)
	else:
		wy = clampf((v.y - MOUTH_THROAT) / (MOUTH_CHIN - MOUTH_THROAT), 0.0, 1.0)
	if wy <= 0.0:
		return 0.0
	var ax := absf(v.x)
	var wx := 1.0
	if ax > MOUTH_HALF_W:
		wx = clampf((MOUTH_HALF_W_END - ax) / (MOUTH_HALF_W_END - MOUTH_HALF_W), 0.0, 1.0)
	if wx <= 0.0:
		return 0.0
	var wz := clampf((v.z - MOUTH_DEPTH_BACK) / (MOUTH_DEPTH_FRONT - MOUTH_DEPTH_BACK), 0.0, 1.0)
	return wy * wx * wz


## Cache each bone's rest origin, and the direction the bone points, which for a
## limb bone is simply "toward my child". Bones with no child of their own take
## the direction they had coming in, so hands and feet still have a valid axis.
func _read_rest() -> void:
	# The tip bones must be cached too, not just the joints: `along` is built as
	# "direction toward my child", so a bone whose child is missing from this list
	# ends up with no direction at all and `_aim` silently skips it. That is
	# exactly what had happened to `jaw` — the mouth code ran every frame and
	# produced no motion, because `along["jaw"]` was never filled in.
	var names := ["hip", "spine_01", "spine_02", "spine_03", "neck", "head", "head_end",
		"jaw", "jaw_end",
		"shoulder_l", "upperarm_l", "lowerarm_l", "hand_l",
		"shoulder_r", "upperarm_r", "lowerarm_r", "hand_r",
		"upperleg_l", "lowerleg_l", "foot_l", "ball_l",
		"upperleg_r", "lowerleg_r", "foot_r", "ball_r"]
	# Everything below is keyed by PROJECT name (`hand_l`), whatever the model
	# calls the bone. `_bn` is the only place that has to know the difference, so
	# the rest of this file and every animator reading it keeps one vocabulary.
	for n in names:
		var i := skel.find_bone(_bn(n))
		if i < 0:
			continue
		origin[n] = skel.get_bone_global_rest(i).origin
	for n in names:
		if not origin.has(n):
			continue
		var child := _child_bone(n)
		if child != "" and origin.has(child):
			along[n] = (origin[child] - origin[n]).normalized()
	for n in ["hand_l", "hand_r", "foot_l", "foot_r", "jaw", "head", "neck", "hip"]:
		if not along.has(n) and origin.has(n):
			var parent := _parent_bone(n)
			if parent != "" and along.has(parent):
				along[n] = along[parent]
	# `hip` is the skeleton root: it has no parent and no entry in _child_bone,
	# so it ends up with no rest direction at all — and _aim() bails out on a bone
	# with no `along` entry. That silently made the pelvis override a no-op. Give
	# it the spine's upward rest axis, which is the direction a pelvis points.
	if not along.has("hip") and along.has("spine_01"):
		along["hip"] = along["spine_01"]


func _child_bone(n: String) -> String:
	match n:
		"spine_01": return "spine_03"
		"spine_03": return "neck"
		"neck": return "head"
		"head": return "head_end"
		"jaw": return "jaw_end"
		"shoulder_l": return "upperarm_l"
		"upperarm_l": return "lowerarm_l"
		"lowerarm_l": return "hand_l"
		"hand_l": return ""
		"shoulder_r": return "upperarm_r"
		"upperarm_r": return "lowerarm_r"
		"lowerarm_r": return "hand_r"
		"hand_r": return ""
		"upperleg_l": return "lowerleg_l"
		"lowerleg_l": return "foot_l"
		"foot_l": return "ball_l"
		"upperleg_r": return "lowerleg_r"
		"lowerleg_r": return "foot_r"
		"foot_r": return "ball_r"
	return ""


func _parent_bone(n: String) -> String:
	match n:
		"spine_01": return "hip"
		"spine_03": return "spine_02"
		"neck": return "spine_03"
		"head": return "neck"
		"jaw": return "head"
		"shoulder_l": return "spine_03"
		"upperarm_l": return "shoulder_l"
		"lowerarm_l": return "upperarm_l"
		"hand_l": return "lowerarm_l"
		"shoulder_r": return "spine_03"
		"upperarm_r": return "shoulder_r"
		"lowerarm_r": return "upperarm_r"
		"hand_r": return "lowerarm_r"
		"upperleg_l": return "hip"
		"lowerleg_l": return "upperleg_l"
		"foot_l": return "lowerleg_l"
		"upperleg_r": return "hip"
		"lowerleg_r": return "upperleg_r"
		"foot_r": return "lowerleg_r"
	return ""


func has_bone(n: String) -> bool:
	return origin.has(n)


func bone_index(n: String) -> int:
	return skel.find_bone(_bn(n)) if skel else -1


## The model's own name for a project bone (`hand_l` -> `mixamorig:RightHand` or
## whatever this rig uses). Callers that hand bone names to Skeleton3D directly —
## probes, the jaw measurement in playtest.gd — need this, not the project name.
func model_bone(n: String) -> String:
	return _bn(n)


## Point a bone from its current joint position toward `dir` (rig-local), keeping
## the bone's rest roll. Writes a persistent global override, so the result does
## not depend on what the parent bone was doing.
func _aim(n: String, from: Vector3, dir: Vector3) -> void:
	if not origin.has(n) or not along.has(n) or dir.length_squared() < 1e-8:
		return
	var idx := skel.find_bone(_bn(n))
	if idx < 0:
		return
	var rest_basis: Basis = skel.get_bone_global_rest(idx).basis
	# `along` is already a skeleton-space direction (a difference of two
	# skeleton-space rest origins), so it must NOT be pushed through the rest
	# basis again — doing so aimed every arm 35 degrees into the floor and made
	# the jacket sleeves flare out like umbrellas.
	var rest_dir: Vector3 = (along[n] as Vector3).normalized()
	var want := dir.normalized()
	var q := Quaternion(rest_dir, want)
	# A bone aimed straight along its own rest axis would be a zero-length arc;
	# Quaternion(from, to) already handles the antiparallel case, this guards the
	# degenerate one.
	if rest_dir.dot(want) < -0.9999:
		q = Quaternion(Vector3.UP, PI)
	var basis := Basis(q) * rest_basis
	skel.set_bone_global_pose_override(idx, Transform3D(basis, from), 1.0, true)


## Like `_place_arm`, but the hand's roll is pinned to the weapon's bore. The
## upper arm and forearm behave exactly as before; only the wrist is oriented.
func _place_arm_rolled(shoulder: Vector3, target: Vector3, side: String,
		grab: Vector3, roll_ref: Vector3) -> void:
	var g: Dictionary = arm_geo.get(side, {})
	if g.is_empty():
		return
	var sgn := 1.0 if side == "l" else -1.0
	# With a weapon in hand the elbow tucks DOWN and in, not out: a shooter's
	# elbows hang under the gun. The old pole pointed them out and back, which on
	# the two-handed carry render flared both arms into a scarecrow pose.
	var pole := Vector3(sgn * 0.35, -1.0, -0.28).normalized()
	var res := _solve_ik(shoulder, target, g["ua"], g["la"], pole)
	var mid: Vector3 = res[0]
	var end: Vector3 = res[1]
	_aim("upperarm_" + side, shoulder, mid - shoulder)
	_aim("lowerarm_" + side, mid, end - mid)
	var to_grip := grab - end
	if to_grip.length() > 1e-4:
		_aim_hand(side, end, to_grip, roll_ref)


## Orient a hand so the PALM faces the gun and the fingers close around it.
##
## Measured facts about these rigs, from `probe_hand_axes`, identical on hopper,
## eleven and carla: in the hand bone's own space the fingers run along +Y
## (`local fdir = (0, 0.99, 0.05)`) and the palm normal is +X on the left hand
## and -X on the right (`local palm_n = (+0.99, ...)` / `(-1.0, ...)`).
##
## Two measured failures led here. First, `_aim` alone takes the shortest arc and
## leaves the roll arbitrary, which put both palms facing OUTWARD — the hero
## appeared to be offering the shotgun on open palms. Second, even after the palm
## was made to face the gun, the hand was still oriented with its fingers ALONG
## the bore, so the hero pointed at the gun instead of gripping it: from the side
## the fingers read as a splayed fan running parallel to the barrel.
##
## A hand grips a rod with the metacarpals ACROSS it, not along it, so the finger
## direction here is the bore swung down by GRIP_DROOP. The curl then carries the
## fingertips inward, under the gun, which is what a real wrap looks like.
## Measured, not guessed. `probe_grip_sweep.gd` swept droop × curl and scored
## every combination by the mean and worst distance from each fingertip to the
## gun's real triangles. 0.96 rad (~55 degrees) left the worst digit 5.5-5.9 cm
## off the wood on hopper and 4.2 cm on carla — i.e. one finger visibly closed on
## air. Lower is better on all three rigs (hopper 0.042 m, carla 0.027 m,
## eleven 0.021 m at the shallowest droop tested), so the hand crosses the rod
## more squarely than the old "fingers run under the barrel" idea assumed.
const GRIP_DROOP := 0.42   # radians below the bore, ~24 degrees


## The palm normal in RIG space, for this hand and this gun.
##
## One definition, used by both the wrist solve (`_wrist_for`) and the bone
## orientation (`_aim_hand`). When they were computed separately they could
## disagree, and the measured symptom was a palm that faced the gun while the
## wrist sat somewhere else.
func _palm_normal(side: String, bore: Vector3) -> Vector3:
	var b := bore.normalized()
	if b.length() < 1e-4:
		b = Vector3.FORWARD
	# Inward across the body: right hand faces +X (the character's left), left
	# hand faces -X. Projected perpendicular to the bore so the grip is square to
	# the gun rather than to the world.
	var inward := Vector3(1.0, 0.0, 0.0) if side == "r" else Vector3(-1.0, 0.0, 0.0)
	var x := inward - b * inward.dot(b)
	if x.length() < 1e-3:
		x = inward
	x = x.normalized()
	# The bone's local X is the palm normal on the LEFT and its negative on the
	# RIGHT, so the basis X column takes the opposite sign on the right hand.
	if side == "r":
		x = -x
	return x


## How far the SUPPORT palm is lifted OFF the bore line, in metres.
##
## Measured with `probe_grip_offset.gd`: with the palm centre exactly on the bore,
## the fingertip-to-surface gap shrank from 0.056 m to 0.007 m on hopper and from
## 0.052 m to 0.011 m on eleven when the palm was pushed out by about the
## fore-end's half-thickness. The pump is 0.064 x 0.062 m, so ~0.02 m is what the
## art supplies.
##
## Deliberately applied to the support hand ONLY. `probe_grip_dir.gd` measured
## which way the nearest surface lies from each grip point, and the two point in
## nearly opposite directions: the support grip needs the palm ~0.019 m DOWN onto
## the magazine tube, while the trigger grip needs it ~0.029 m UP (the guard
## hangs below the bore). Lifting both along the palm normal — which is
## horizontal — improved every left hand and made every right hand worse
## (hopper 0.034 -> 0.048 m), so the trigger hand keeps its solved position.
const PALM_LIFT := 0.020


func _aim_hand(side: String, from: Vector3, toward: Vector3, bore: Vector3) -> void:
	var idx := skel.find_bone(_bn("hand_" + side))
	if idx < 0:
		return
	var b := bore.normalized()
	var x := _palm_normal(side, bore)
	# Fingers cross the gun rather than running down it. Same rule the wrist solve
	# uses, via `_hand_dir`.
	var y := _hand_dir(side, toward, bore)
	if y.length() < 1e-4:
		y = toward.normalized()
	var z := x.cross(y)
	if z.length() < 1e-5:
		return
	z = z.normalized()
	x = y.cross(z).normalized()
	skel.set_bone_global_pose_override(idx,
		Transform3D(Basis(x, y, z), from), 1.0, true)


## Aim a bone AND pin its roll to a reference direction.
##
## `_aim` takes the shortest arc from the bone's rest direction to `dir`, which
## leaves the roll about that axis completely arbitrary. For an arm or a leg that
## is harmless; for a HAND reaching for a grip it is not — measured on the
## two-handed carry render, both palms ended up facing outward, as if the hero
## were offering the shotgun rather than holding it. The fingers were curling
## correctly into thin air beside the gun.
##
## `roll_ref` is tied to the weapon's bore, so the hand is oriented by the gun it
## is holding instead of by whatever the shortest arc happened to produce.
func _aim_rolled(n: String, from: Vector3, dir: Vector3, roll_ref: Vector3) -> void:
	if not origin.has(n) or not along.has(n) or dir.length_squared() < 1e-8:
		return
	var idx := skel.find_bone(_bn(n))
	if idx < 0:
		return
	var rest_basis: Basis = skel.get_bone_global_rest(idx).basis
	var rest_dir: Vector3 = (along[n] as Vector3).normalized()
	var want := dir.normalized()
	var q := Quaternion(rest_dir, want)
	if rest_dir.dot(want) < -0.9999:
		q = Quaternion(Vector3.UP, PI)
	var rb := Basis(q) * rest_basis
	# Roll about `want` until this bone's Z sits as close to roll_ref as it can.
	var z := rb.z
	var proj := z - want * z.dot(want)
	var ref := roll_ref - want * roll_ref.dot(want)
	if proj.length() > 1e-4 and ref.length() > 1e-4:
		proj = proj.normalized()
		ref = ref.normalized()
		var s := want.dot(proj.cross(ref))
		var ang := acos(clampf(proj.dot(ref), -1.0, 1.0))
		if s < 0.0:
			ang = -ang
		rb = Basis(want, ang) * rb
	skel.set_bone_global_pose_override(idx, Transform3D(rb, from), 1.0, true)


## Two-bone IK. Returns [mid_joint_pos, end_pos].
func _solve_ik(root: Vector3, target: Vector3, l1: float, l2: float,
		pole: Vector3) -> Array:
	var to_t := target - root
	var d := to_t.length()
	if d < 1e-5:
		return [root + Vector3(0, -l1, 0), target]
	var n: Vector3 = to_t / d
	var dc := clampf(d, absf(l1 - l2) + 1e-4, l1 + l2 - 1e-4)
	# law of cosines: angle at the root between the chain direction and the
	# upper bone
	var cos_a := clampf((l1 * l1 + dc * dc - l2 * l2) / (2.0 * l1 * dc), -1.0, 1.0)
	var a := acos(cos_a)
	var perp: Vector3 = pole - n * pole.dot(n)
	if perp.length_squared() < 1e-8:
		perp = n.cross(Vector3.RIGHT)
		if perp.length_squared() < 1e-8:
			perp = n.cross(Vector3.UP)
	perp = perp.normalized()
	var mid := root + (n * cos(a) + perp * sin(a)) * l1
	return [mid, root + n * dc]


func _bone_len(n: String) -> float:
	var c := _child_bone(n)
	if c == "" or not origin.has(c):
		return 0.0
	return (origin[c] - origin[n]).length()


# ---------------------------------------------------------------------------
#  Frame
# ---------------------------------------------------------------------------

func animate(dt: float, speed: float, speaking: bool, gesture := "") -> void:
	_t += dt
	_speed = lerpf(_speed, speed, Humanoid.ease_w(dt, 9.0))
	_speaking = speaking
	if gesture != "":
		_gesture = gesture

	# --- gait -------------------------------------------------------------
	# Cadence is derived, not assumed. A planted foot is stationary exactly when
	#     2*A = speed * contact / cadence,
	# so cadence = speed * contact / (2*A). A is whatever the leg can actually
	# reach at this pelvis height. Before this change the cadence was pinned at
	# speed/0.78 cycles/s while the foot covered 4*step, which slid the planted
	# foot backwards at 41-51% of walking speed (78-98% running) and stepped
	# 13-27 times a second.
	var spd := clampf(_speed, 0.0, RUN_REF)
	var spr := clampf((spd - WALK_REF) / maxf(RUN_REF - WALK_REF, 0.001), 0.0, 1.0)
	var contact := lerpf(CONTACT_WALK, CONTACT_RUN, spr)
	# THE CROUCH IS A WALKING POSTURE AND MUST VANISH AT STANDSTILL.
	#
	# `_crouch_for` returns `dy * CROUCH_WALK`, where `dy` is capped at 0.6 m, so
	# it is 0.078 m on every rig regardless of height. That was applied at every
	# speed, including zero, on top of legs whose rest pose is DEAD STRAIGHT
	# (mike: thigh 0.4799 + shin 0.3651 = 0.8450 = the hip-to-ankle distance).
	# Pushing the pelvis 7.8 cm down onto a straight leg is geometrically a full
	# knee fold: the law of cosines puts the knee 0.175 m forward, and
	# `probe_idle_squat.gd` measured exactly 0.1753 m. That is the lean-back
	# squat every character was standing in — arms folded at the belly, pelvis
	# behind the knees — and it is why `probe_pose_stage.gd` showed the raw .glb
	# and the built rig standing upright while one animate() folded them.
	#
	# Scaling by `_gait_w` (already the "am I walking" weight, 0 at standstill,
	# 1 by 0.55 m/s) restores the authored rest stance and still gives the
	# walking cycle the knee flexion it needs — at full walk the 0.078 m drop
	# asks for ~21 degrees at mid-stance, which is what a real gait carries.
	# `_gait_w` is advanced BEFORE this line now, so the two agree on a frame.
	_gait_w = lerpf(_gait_w, clampf(spd / 0.55, 0.0, 1.0), Humanoid.ease_w(dt, 6.0))
	# `crouch_max` is the CONTACT drop — the worst-case pelvis height this stride
	# needs — and it is used for one thing only: sizing the stride. Applying it
	# at every phase was the bug. See `drop` below.
	var crouch_max := _crouch_for(spr) * _gait_w
	var amp := minf(_half_stride("l", crouch_max), _half_stride("r", crouch_max))
	var cadence := 0.0
	if amp > 0.01 and spd > 0.05:
		cadence = spd * contact / (2.0 * amp)
	_phase = fmod(_phase + cadence * dt, 1.0)

	# When the character stops, the phase stops advancing — which used to freeze
	# the legs mid-stride, leaving one foot 7.5 cm in the air for a whole
	# conversation. Ease the whole cycle back to a neutral stance instead.

	var stride := clampf(spd / WALK_REF, 0.0, 2.0)
	var sway := sin(_phase * TAU) * 0.022 * clampf(stride, 0.0, 1.0)
	# THE PELVIS HEIGHT HAS TO FOLLOW THE PHASE, NOT SIT AT A CONSTANT.
	#
	# The old line was `drop = crouch + bob`, i.e. a constant 0.109 m of drop at
	# walk speed PLUS a bob that was largest at mid-stance. The constant drop is
	# the correct budget at CONTACT, where the leg is stretched diagonally forward
	# and the foot is a full half-stride ahead. Applying it at MID-STANCE — where
	# the foot passes almost directly under the hip — presses the pelvis 10.9 cm
	# onto a leg whose rest pose is dead straight, and the law of cosines turns
	# that into a permanent ~59 deg knee bend: measured over a full cycle at
	# 1.6 m/s, knee min 1.8 / max 74.5 / MEAN 50.5 deg, hip 0.8521-0.8601 against
	# a 0.9690 rest. That is the "wading through knee-deep water" walk, and it is
	# why the legs never straighten between steps. It is a different bug from the
	# idle crouch, which was fixed by `_gait_w` and measures 5.5 deg / 0.0000 m.
	#
	# Real gait has the pelvis HIGHEST at mid-stance (the support leg is at its
	# straightest) and LOWEST at double support. `dip` reproduces that: 1.0 at a
	# contact, 0.0 at mid-stance. Keeping the contact value for `amp` above means
	# the stride length and cadence are untouched — only the height varies.
	var dip := 0.5 + 0.5 * cos(_phase * TAU * 2.0)
	var drop := crouch_max * lerpf(0.15, 1.0, dip)
	var lean_amt := 0.030 + 0.075 * clampf(spr, 0.0, 1.0)
	# Aiming leans the whole upper body: the shoulders rotate toward the target
	# before the arms do, which is what separates "aiming" from "holding a prop
	# out at chest height". Positive aim_pitch (looking up) leans back.
	lean_amt -= aim_pitch * 0.16 * _hold_blend
	_lean = lean_amt

	# --- spine and head -------------------------------------------------
	var hip: Vector3 = origin.get("hip", Vector3(0, 0.95, 0))
	var up := Vector3(0, 1, 0)
	var tilted := (up + Vector3(0, 0, lean_amt)).normalized()

	# AAA Idle micro-movements (breathing, fidget, weight shift)
	var idle_weight: float = clampf(1.0 - _gait_w, 0.0, 1.0)
	_breath_phase = fmod(_breath_phase + dt * 1.8, TAU)
	_weight_shift_phase = fmod(_weight_shift_phase + dt * 0.45, TAU)
	var breath_y := sin(_breath_phase) * 0.0035 * idle_weight
	var shift_x := sin(_weight_shift_phase) * 0.0045 * idle_weight
	var shift_roll := cos(_weight_shift_phase) * 0.003 * idle_weight

	# Drive the pelvis too, not just everything above and below it. The legs and
	# spine are written with absolute overrides, so leaving `hip` at its rest
	# transform left a static pelvis under a spine that drops with the bob — the
	# waist seam was being stretched ~2.4 cm twice per step on every rig.
	#
	# The offset must match spine_base's exactly (-drop, same sway) or the two
	# ends of the seam move apart anyway: a first attempt dropped the pelvis by
	# only 55% of the spine's drop and compressed the waist by 7.6 cm, which is
	# worse than the stretch it was meant to fix. The pelvis and the spine base
	# are one rigid unit, so they take the same translation.
	var hip_pos: Vector3 = hip + Vector3(sway + shift_x, -drop + breath_y * 0.5, 0)
	_aim("hip", hip_pos, tilted)
	var spine_base: Vector3 = origin.get("spine_01", hip + Vector3(0, 0.1, 0))
	spine_base += Vector3(sway + shift_x, -drop + breath_y, 0)
	_aim("spine_01", spine_base, tilted)

	var neck_pos: Vector3 = origin.get("neck", spine_base + Vector3(0, 0.45, 0))
	neck_pos += Vector3(sway * 0.5 + shift_x * 0.7, -drop * 0.85 + breath_y * 1.2, lean_amt * 0.20)
	_aim("neck", neck_pos, tilted)

	var head_pos: Vector3 = origin.get("head", neck_pos + Vector3(0, 0.08, 0))
	head_pos += Vector3(sway * 0.6 + shift_x * 0.8, -drop * 0.8 + breath_y * 1.3, lean_amt * 0.3)
	var look := (up + Vector3(0, 0, 0.04 + lean_amt * 0.8)).normalized()

	# Dynamic Look-At IK (Head & Neck tracking target)
	look_at_weight = lerpf(look_at_weight, _target_look_at_weight, Humanoid.ease_w(dt, 5.0))
	if look_at_weight > 0.01 and look_at_target != Vector3.ZERO:
		var to_tgt: Vector3 = to_local(look_at_target) - head_pos
		if to_tgt.length() > 0.1:
			var tgt_dir := to_tgt.normalized()
			# Transform target direction into local up/forward basis
			var fwd_look := Vector3(tgt_dir.x, maxf(tgt_dir.y, -0.4), tgt_dir.z).normalized()
			# Clamp horizontal and vertical look angles to natural neck limits (+/- 55 deg yaw, +/- 30 deg pitch)
			var yaw := clampf(atan2(fwd_look.x, fwd_look.z), deg_to_rad(-55.0), deg_to_rad(55.0))
			var pitch := clampf(asin(clampf(fwd_look.y, -0.6, 0.6)), deg_to_rad(-30.0), deg_to_rad(30.0))
			var clamped_dir := Basis(Vector3.UP, yaw) * Basis(Vector3.RIGHT, -pitch) * Vector3(0, 0, 1)
			# Convert to _aim convention (+Y up, +Z fwd tilt)
			var aim_look := (up + clamped_dir * 0.85).normalized()
			look = look.slerp(aim_look, look_at_weight)

	_aim("head", head_pos, look)

	# --- legs -----------------------------------------------------------
	# The chain is upperleg -> lowerleg -> foot, so the root is the upperleg
	# joint. Rooting it at `hip` (0.09-0.12 m away from where the leg hangs)
	# over-extended every rig by 5-9 cm even standing still.
	var lift := 0.055 + 0.10 * spr
	for side in ["l", "r"]:
		var g: Dictionary = leg_geo.get(side, {})
		if g.is_empty():
			continue
		var root_o: Vector3 = g["root"]
		var ankle_o: Vector3 = g["ankle"]
		var root := root_o + Vector3(sway * 0.8, -drop, 0.0)
		var p: float = fmod(_phase + (0.0 if side == "l" else 0.5), 1.0)
		var fz := 0.0
		var fy := 0.0
		if p < contact:
			# Stance: the ankle travels +A -> -A linearly in the body's frame,
			# which is what makes it stationary in the world.
			var u: float = p / contact
			fz = amp * (1.0 - 2.0 * u)
		else:
			# Swing: ease forward again, with an arc that clears the ground.
			var u: float = (p - contact) / maxf(1.0 - contact, 0.001)
			var e: float = u * u * (3.0 - 2.0 * u)
			fz = -amp + 2.0 * amp * e
			fy = sin(u * PI) * lift
		# Fade the whole stride toward a neutral stand as the character stops, so
		# the pose never freezes mid-step with a foot in the air.
		fz *= _gait_w
		fy *= _gait_w
		# KEEP THE ANKLE'S OWN DEPTH. The stride offset is an offset from the rest
		# ankle, so it must be ADDED to all three components. Writing `fz` as the
		# absolute z discarded `ankle_o.z`, and five of the eight legs are not at
		# z=0: hopper 0.0177 m, carla 0.0265 m, eleven 0.0115 m. Every one of
		# those feet snapped forward on the first frame and pulled the femur with
		# it — visible as the hips sitting behind the ankles.
		var ankle := Vector3(ankle_o.x, ankle_o.y + fy, ankle_o.z + fz)
		var res := _solve_ik(root, ankle, g["thigh"], g["shin"], Vector3(0, 0, 1))
		var knee_pt: Vector3 = res[0]
		var end: Vector3 = res[1]
		_aim("upperleg_" + side, root, knee_pt - root)
		_aim("lowerleg_" + side, knee_pt, end - knee_pt)
		# Keep the foot at its rest orientation. The previous code aimed it at a
		# constant (0, 0.25, 1), which rotated every foot 50-104 degrees off rest
		# and left the toes 21 cm in the air for the whole cycle.
		var foot_n: String = "foot_" + side
		if along.has(foot_n):
			_aim(foot_n, end, along[foot_n])

	# --- arms -----------------------------------------------------------
	# THE BODY OFFSET THE ARMS CARRY HAS TO INCLUDE THE IDLE MICRO-MOTION.
	#
	# `shift` used to be only sway and pelvis drop. The spine, neck and head all
	# ride on `sway + shift_x` and `breath_y` (above), but the shoulders did not,
	# so at standstill — where sway and drop are both exactly 0 — the torso
	# breathed and shifted its weight while the hands stayed nailed to one fixed
	# point in space. Held at hip height and hip width, that reads as a person
	# with their hands in their pockets, and it is the pose the user complained
	# about (`hipFrac 1.00` on the procedural hang pose, against 0.00-0.10 on
	# every captured take). The arms take the same terms at the weight the
	# shoulders actually follow the spine with.
	var shift := Vector3(sway * 0.5 + shift_x * 0.7, -drop * 0.9 + breath_y, 0)
	body_shift = shift
	var hang := {}
	var talk := {}
	for side in ["l", "r"]:
		var g: Dictionary = arm_geo.get(side, {})
		if g.is_empty():
			continue
		var sh: Vector3 = (g["root"] as Vector3) + shift
		# Arms hang, counter-swinging the legs, held a little out from the body.
		# ANTI-PHASE, not in phase. The ankle's fore-aft position over the cycle is
		# `amp * (1 - 2u)` on the stance half, i.e. a sawtooth that tracks `+cos`;
		# the old `sin(2*pi*p)` arm term correlated with the same-side ankle at
		# +0.208-0.213, so the arm swung forward at the exact instant its own leg
		# did — a puppet/skiing walk. `-cos` measures -0.927, which is the correct
		# contralateral gait. Wrist travel is 0.132 m, so the wrong sign is a
		# visible 13 cm of arc in the wrong direction.
		var sw := -cos((_phase + (0.0 if side == "l" else 0.5)) * TAU) * 0.10 * clampf(stride, 0.0, 1.0)
		# The hand hangs at the arm's own length, and OUTSIDE the hip. The old
		# `sh.x * 0.94` pulled it inward from a shoulder that was already narrower
		# than the trousers, so the whole hand rendered inside the body — see
		# `_measure_clearance` for the numbers. `_stand_x` is that measurement.
		# THE ARM MUST HANG NEARLY STRAIGHT.
		#
		# `len * 0.93` shortened the arm by 7%, and the lateral clearance then ate
		# another few percent of the vertical drop, so the 3-D reach came to 92% of
		# the arm. Solving IK at that ratio is not a relaxed arm — it is
		# `probe_arm_angle.gd`'s measured 41-47 degrees of elbow flexion on all four
		# rigs, which renders as a permanent chicken wing. A relaxed elbow carries
		# 8-20 degrees.
		#
		# So the reach is now specified where it belongs — as a fraction of the
		# arm's own length — and the vertical drop is solved from it after the
		# lateral offset is taken out. `sqrt` of a negative is guarded by maxf, so a
		# very wide clearance simply locks the arm straight instead of failing.
		var arm_len: float = float(g["len"])
		var side_x: float = float(_stand_x.get(side, sh.x))
		# IDLE ARM DRIFT — the second half of "don't stand there with your hands
		# in your pockets".
		#
		# A relaxed standing person does not hold their hands still: the arm hangs
		# from a shoulder that moves with the breath, the elbow drifts, and the
		# wrist wanders a few centimetres on a cycle of several seconds. The hang
		# target was a single fixed point per side, so at standstill the hands were
		# mathematically stationary — the body was alive and the arms were props.
		#
		# Three incommensurate sine terms (0.11 / 0.07 / 0.05 Hz, no common period
		# within a scene) so the drift never reads as a loop, per-side phase offset
		# so the two arms are not mirrored robots, and scaled by `idle_weight` so
		# it disappears the moment the walk cycle's own anti-phase swing takes
		# over. Amplitude is in arm-length fractions for the same reason every
		# other target here is: a 0.03 m wander on a 0.47 m arm is 6%, which reads
		# as alive; on a 0.9 m arm the same 6% is 5 cm of flapping.
		var isw := idle_weight * arm_len
		var ph: float = 0.0 if side == "l" else 1.7
		# MEASURED, not guessed. The first amplitudes here gave a wrist speed of
		# 9.7 mm/s at standstill, against 50-150 mm/s for a person standing and
		# talking in the captured takes — so the arm was "moving" only in the
		# sense that a millimetre of drift is technically motion. A real idle has
		# the hand wandering several centimetres over a few seconds, on several
		# incommensurate periods. These amplitudes were raised until the measured
		# speed lands inside the captured range, with the shapes left alone: slow
		# and continuous, never a twitch.
		var drift_fwd := (sin(_t * 0.69 + ph) * 0.110 + sin(_t * 0.43 + ph * 1.9) * 0.070
			+ sin(_t * 1.13 + ph * 0.4) * 0.030) * isw
		var drift_out := (sin(_t * 0.31 + ph * 0.6) * 0.060 + sin(_t * 0.53 + ph * 1.3) * 0.035
			+ sin(_t * 0.87 + ph * 2.7) * 0.020) * isw
		var drift_up := (sin(_t * 0.47 + ph * 2.3) * 0.045 + sin(_t * 0.77 + ph * 1.1) * 0.022) * isw
		side_x += drift_out
		# SPECIFY THE REACH AGAINST WHAT THE IK ACTUALLY BENDS.
		#
		# `len` is the shoulder-to-wrist CHORD, but `_solve_ik` is given `ua + la`,
		# the segment SUM, and clamps against that. On a rest pose with any elbow
		# flexion at all the chord is shorter, so `len * 0.993` came to 97.0% of the
		# sum on hopper (ua 0.3167 + la 0.2186 = 0.5354 vs len 0.5231) — a 28.5 deg
		# elbow on every adult scan, against the 8-20 this comment asks for. Mike
		# hides it because his chord happens to equal his sum exactly, which is why
		# the bug survived: it reads fine on the child rig and cocks out the adults.
		# 0.985 of the SUM gives ~20 deg.
		var seg_sum: float = float(g["ua"]) + float(g["la"])
		var want_reach: float = maxf(arm_len, seg_sum) * 0.985
		var lateral: float = side_x - sh.x
		var fwd: float = sw + drift_fwd
		var drop2: float = want_reach * want_reach - lateral * lateral - fwd * fwd
		var hang_reach: float = sqrt(maxf(drop2, 0.0001))
		hang[side] = Vector3(side_x, sh.y - hang_reach + drift_up, fwd)
	_last_hang = hang

	# --- weapon hold -----------------------------------------------------
	# Runs BEFORE the arm placement below so the hold targets win over both the
	# hang pose and the talking gesture: a hero holding a shotgun at the ready
	# must not keep gesturing with the same hand.
	_hold_blend = lerpf(_hold_blend, 1.0 if hold_on else 0.0, Humanoid.ease_w(dt, 9.0))
	if _hold_blend > 0.002:
		# hold_r / hold_l arrive in rig-local space measured from the rig origin,
		# and `hang` targets already carry the body's sway/drop offset in `shift`,
		# so the same offset is added here or the hands stay put while the torso
		# dips on every step.
		if arm_geo.has("r"):
			hang["r"] = (hang["r"] as Vector3).lerp(
				_wrist_for("r", hold_r, hold_roll) + shift, _hold_blend)
		if arm_geo.has("l") and hold_l != Vector3.ZERO:
			# A one-handed gun keeps the left hand down; only a two-handed hold
			# pulls it onto the fore-end.
			hang["l"] = (hang["l"] as Vector3).lerp(
				_wrist_for("l", hold_l, hold_roll) + shift, _hold_blend)
	# Gestures are expressed as fractions of each arm's own length, because the
	# old absolute targets were tuned on a 1.86 m scan and exceeded Mike's
	# 0.25 m arm by up to 88%, locking his elbow straight and parking his hand
	# 13 cm short of every gesture.
	# The gesture now changes PER LINE, which means it changes many times in a
	# conversation. A style switch is a different set of hand targets in the same
	# instant, so the raw targets are eased against the previous frame's: without
	# this, every line change teleports the hand between poses in one frame, which
	# is the same defect the arm/hang blend was added to fix, one level up.
	var fresh := _gesture_targets()
	# First frame ever: adopt the target outright. Easing from an empty dictionary
	# is not easing — the hand would start at whatever the previous pose left and
	# then chase a target a third of a metre away, which is the 0.56 m single-frame
	# jump `probe_gesture_lib.gd` reported for `explain` while every other style
	# measured 0.02-0.10 m.
	if _talk_prev.is_empty():
		talk = fresh.duplicate()
	else:
		var k := Humanoid.ease_w(dt, GESTURE_EASE)
		talk = {}
		for side in ["l", "r"]:
			if fresh.has(side) and _talk_prev.has(side):
				talk[side] = (_talk_prev[side] as Vector3).lerp(
					fresh[side] as Vector3, k)
			elif fresh.has(side):
				talk[side] = fresh[side]
	_talk_prev = fresh.duplicate()
	# Blend rather than switch: the old code snapped between the hanging pose and
	# the gesture pose in one frame, teleporting the hand 0.23-0.57 m — and again
	# on every line change.
	var want_blend := 1.0 if _speaking else 0.0
	_arm_blend = lerpf(_arm_blend, want_blend, Humanoid.ease_w(dt, 7.0))
	for side in ["l", "r"]:
		var g: Dictionary = arm_geo.get(side, {})
		if g.is_empty() or not hang.has(side):
			continue
		var target: Vector3 = hang[side]
		if talk.has(side):
			# THE GESTURE TARGETS ARE ANCHORED ON THE *REST* SHOULDER.
			#
			# `_gesture_targets()` builds every pose from `arm_geo[side]["root"]`,
			# which is the rest-space shoulder, while `hang` and the weapon `hold`
			# both carry `shift` — the pelvis's sway and drop for this frame. Blending
			# the two spaces directly meant the gesture hand stayed pinned in rest
			# space while the torso moved under it: measured at 4.0 m/s the wrist sat
			# 0.0002-0.0008 m from the RAW target but 0.127 m from the correctly
			# shifted one, i.e. a full hand-length above the dipped torso. The arm
			# then reads as unnaturally long and the hand never comes down to chest
			# height, which is a large part of why the gestures looked wrong while
			# walking. Add the same offset the other two targets already take.
			target = (hang[side] as Vector3).lerp(
				(talk[side] as Vector3) + shift, _arm_blend)
		var sh: Vector3 = (g["root"] as Vector3) + shift
		# Which grip point this hand is taking hold of, if any. Passed so the hand
		# bone aims AT the gun instead of hanging in its resting direction.
		var grab := Vector3.ZERO
		if _hold_blend > 0.05:
			if side == "r":
				grab = hold_r + shift
			elif hold_l != Vector3.ZERO:
				grab = hold_l + shift
		if grab != Vector3.ZERO and hold_roll != Vector3.ZERO:
			_place_arm_rolled(sh, target, side, grab, hold_roll)
		else:
			_place_arm(sh, target, side, grab)

	_update_fingers(dt)
	_update_jaw(dt)
	# AFTER the clip, not before.
	#
	# `_update_mocap` writes every bone with a global pose override, including the
	# head, so a jaw solved first is discarded a few lines later. The mouth is the
	# one place the user's requirement outranks the clip: dialogue must visibly
	# move even when the character is playing a downloaded idle, and long clips
	# carry no jaw data at all. Re-solving once the clip is down composes the lip
	# motion ON TOP of whatever the body is doing.
	_update_mocap(dt)
	if _mc_blend > 0.004:
		_solve_jaw()
	_update_bvh(dt)
	if _bvh_blend > 0.004:
		_solve_jaw()
	_update_sweat_and_mud(dt, speed)


# ---------------------------------------------------------------------------
#  Downloaded motion capture
# ---------------------------------------------------------------------------
# rig.gd synthesizes. That is why the walk reads as a walk but never as a person
# walking: a procedural cycle cannot produce the weight shift, the arm swing
# lagging the leg, or the timing of a real body. The libraries installed under
# assets/anim have those, and this layer plays them instead of the synth.
#
# Deltas, not absolute poses. The library's rest pose and this rig's rest pose
# do not agree — the arm's local -Z points down the arm on one and somewhere
# else on the other — so copying an absolute rotation folds the character in
# half. Applying the clip's FRAME-TO-FRAME delta in the target bone's own local
# space transfers motion without touching rest orientation.
#
# Measured by probe_retarget_play.gd before this was wired: `LightWalking` drives
# 19/56 bones with real excursions (RightFoot 84 degrees, RightUpperLeg 69,
# LeftUpperLeg 56); the ShooterLib `idle` moves 17/52 on the same rig.

## Game action currently being played, or "" for the procedural path.
var mocap_action := ""
## Clip playback state. `_mc_lib`/`_mc_clip` are resolved once per action change.
var _mc_lib: AnimationLibrary
var _mc_clip: Animation
var _mc_bind: Array = []
## bone index -> its REST LOCAL rotation, cached at build. The mocap write
## composes each clip frame onto this, so it must be the local rest and not the
## global one: the global rest already folds in every ancestor's rotation.
var _mc_rest_local: Array = []
## Short name of the library _mc_clip came from — the key for its hierarchy.
var _mc_lib_name := ""
var _mc_prev: Dictionary = {}       # source bone key -> last sampled rotation
var _mc_acc: Dictionary = {}        # target bone index -> accumulated rotation
var _mc_time := 0.0
var _mc_speed := 1.0
## Weight of the mocap layer over the procedural one, eased so a scene can bring
## a clip in and out without a snap. At 0 the rig is exactly as it was.
var _mc_blend := 0.0
## Clips whose first frame is a standing pose; used when a loop has to be entered
## mid-conversation without the character starting to walk.
var _mc_want_blend := 0.0
## Height-driven ceiling on the clip's weight; see play_action. 1.0 means "this
## body is the size the clip was authored for".
var _mc_weight_scale := 1.0
## Per-bone reduction of the clip's deviation for a body shorter than the actor
## the clip was shot on. 1.0 = full clip, 0.8 = swing 80% as far.
var _mc_pose_scale := 1.0


## Play a named game action ("walk", "idle", "pistol_aim", ...) through this rig.
##
## Returns false when the action is unknown or its library is missing, in which
## case the procedural animation stays in charge — a missing clip must never
## leave the character standing frozen.
func play_action(action: String, speed := 1.0) -> bool:
	if action == mocap_action and _mc_clip != null:
		_mc_speed = speed
		return true
	var got := AnimLib.resolve_clip(action)
	if String(got[0]) == "":
		return false
	var lib := AnimLib.load_library(String(got[0]))
	if lib == null:
		return false
	var clip: Animation = lib.get_animation(String(got[1]))
	if clip == null:
		return false
	_mc_lib = lib
	_mc_clip = clip
	_mc_time = 0.0
	_mc_speed = speed
	mocap_action = action
	_mc_prev.clear()
	_mc_acc.clear()
	# Bind the clip's tracks to this rig's bones through the project's own
	# humanoid table. Without a table the rig is 20-bone Mike and this maps 5
	# slots, which is not worth blending against a working synth.
	_mc_bind.clear()
	var slots: Dictionary = Humanoid.resolve(skel)
	var src_rest := AnimLib.source_rest(String(got[0]))
	for t in clip.get_track_count():
		if clip.track_get_type(t) != Animation.TYPE_ROTATION_3D:
			continue
		var key := String(clip.track_get_path(t).get_concatenated_subnames())
		var slot := AnimLib.slot_of(key)
		if slot == "" or not slots.has(slot):
			continue
		var d := skel.find_bone(String(slots[slot]))
		if d < 0:
			continue
		# Store [track, target bone, SOURCE bone name]. The track index is only used by
		# the no-model fallback; the normal path recomputes from the library's
		# hierarchy. A per-bone local rotation cannot be transferred between two rigs
		# whose rest axes disagree (measured up to 180 deg on the legs here), but a
		# WORLD-space deviation can.
		_mc_lib_name = String(got[0])
		# REST-AXIS ALIGNMENT, precomputed once per bind entry.
		#
		# `Basis(dev) * grest.basis` transfers a WORLD deviation, which is the right
		# shape — but it assumes the two skeletons agree on which way the bone
		# points at rest. They do not: measured, ual2's upper arm rests T-posed at
		# (1.00, 0.00, -0.02) while every character here rests A-posed at
		# (0.71, -0.71, 0.00) — exactly 45.0 degrees apart. The same deviation then
		# swings the target arm 45 degrees past where the source went, and the
		# whole arm chain folds inward. Measured on hopper playing ual2
		# Idle_No_Loop: `hand_l` ended up 0.104 m on the WRONG side of the pelvis
		# (the source has it 0.344 m on the left), i.e. both hands crossed in front
		# of the body in every idle, walk and talk clip on all four characters.
		# Torso and legs are unaffected (their rest directions agree to 1.9/2.0
		# degrees), which is exactly why it read as "the arms are broken".
		#
		# The alignment is the shortest arc taking the target's rest direction onto
		# the source's, applied ON THE RIGHT of the deviation so it corrects the
		# deviation before it is laid onto the target's own rest basis. It has to
		# be per mapped bone, not just at chain roots: roots-only left the 45
		# degree upper-arm bias completely intact.
		_mc_bind.append([t, d, key, _align_to_source(key, d)])
	_drive_descendants()
	_mc_bind.sort_custom(func(a, b): return _depth(int(a[1])) < _depth(int(b[1])))
	# How much of the clip's rotation to keep, decided by body SIZE.
	#
	# A clip is authored on a ~1.80 m actor. Played unbent on a 1.45 m child, the
	# same joint rotations travel a shorter arc — which is correct for the bones —
	# but the torso, shoulders and hips of these libraries also encode a lot of
	# sway that reads as oversized on a small frame. Measured on Mike (1.45 m,
	# 22 bones): `idle` moved a hand 0.41 m against a 0.33 m arm, i.e. the whole
	# limb length, in a clip that is supposed to be standing still.
	#
	# Scaling a ROTATION is not a thing, so what is scaled is how much of the clip
	# the blend asks for: a ratio of heights under 1 pulls the mocap layer back
	# toward the procedural pose by the square of the ratio, which keeps an adult
	# at full clip and calms a child without freezing them.
	var ratio := clampf(height / 1.80, 0.55, 1.15)
	_mc_weight_scale = clampf(ratio * ratio, 0.30, 1.0)
	# Damp each bone's deviation to what this body can actually swing.
	#
	# Weight alone cannot do this: dropping the blend blends toward the
	# PROCEDURAL pose, which for a belly-thrown rig is a different kind of wrong,
	# and the probe that forces the blend to 1 never sees the reduction at all.
	# So the clip's own rotation is reduced in place — slerp toward identity by the
	# height ratio — while the parent chain stays intact. A 1.45 m body then swings
	# its arms ~80% as far as the 1.80 m actor the clip was shot on.
	_mc_pose_scale = clampf((height / 1.80) / 1.0, 0.55, 1.0)
	return true


## The shortest arc taking the TARGET's rest bone direction onto the SOURCE's,
## used to rotate a world-space clip deviation into the target's rest frame.
##
## Both directions come from the two skeletons' rest poses, so this is computed
## once per bind entry and costs nothing at runtime. Returns IDENTITY whenever
## either side lacks usable data, which makes the unaligned behaviour the
## fallback rather than a crash.
func _align_to_source(src_key: String, dst: int) -> Quaternion:
	var plan := AnimLib.source_plan(_mc_lib_name)
	var dirs: Array = plan.get("rest_dir", [])
	var by_name: Dictionary = plan.get("by_name", {})
	var si: int = int(by_name.get(src_key, -1))
	if si < 0 or si >= dirs.size():
		return Quaternion.IDENTITY
	var s_dir: Vector3 = dirs[si]
	if s_dir.length_squared() < 1e-6:
		return Quaternion.IDENTITY
	var child := skel.get_bone_children(dst)
	if child.is_empty():
		return Quaternion.IDENTITY
	var t_dir: Vector3 = (skel.get_bone_global_rest(int(child[0])).origin \
		- skel.get_bone_global_rest(dst).origin)
	if t_dir.length_squared() < 1e-8:
		return Quaternion.IDENTITY
	t_dir = t_dir.normalized()
	return Quaternion(t_dir, s_dir.normalized())


## Extend the write to every DESCENDANT of a driven bone, with no clip data.
##
## Measured reason: `hand_l` is driven by the clip but every finger under it is
## not, and a synthesized `jaw` sits under a driven `head`. An undriven child keeps
## whatever pose it last held while its parent rotates away, so the fingers were
## left behind and the jaw hung below the neck with a visible gap. A child must be
## carried by its parent, and with an identity delta that is exactly "keep your
## rest orientation, follow your parent's motion".
func _drive_descendants() -> void:
	var driven := {}
	for p in _mc_bind:
		driven[int(p[1])] = true
	# The MOUTH is owned by `_solve_jaw`, not by the clip.
	#
	# Every library clip drives `Head`, and `jaw`/`jaw_end` sit under it, so the
	# carry pass swept them in and wrote absolute overrides on top of the lip
	# driver. The jaw read as frozen on the measurement tools while the mouth
	# visually moved — the override went to `jaw_end`, and `jaw_end` is exactly what
	# playtest, scene_shot, speech_check and check_scene_gesture measure. A moving
	# part and a frozen measurement of that part is the worst of both.
	var jaw_idx := skel.find_bone(_bn("jaw"))
	var jaw_end_idx := skel.find_bone("jaw_end")
	var keep: Array = []
	for p in _mc_bind:
		var d := int(p[1])
		if d == jaw_idx or d == jaw_end_idx:
			# Bound from a clip's own track (a library that DOES carry a jaw). The
			# lip driver still wins: dialogue must move even when the clip says
			# nothing, and the libraries in use here have no jaw track at all.
			continue
		keep.append(p)
	_mc_bind = keep
	if jaw_idx >= 0:
		driven[jaw_idx] = true
	if jaw_end_idx >= 0:
		driven[jaw_end_idx] = true
	var n := skel.get_bone_count()
	for i in n:
		if driven.has(i):
			continue
		var p := skel.get_bone_parent(i)
		var under := false
		while p >= 0:
			if driven.has(p):
				under = true
				break
			p = skel.get_bone_parent(p)
		if under:
			# Track -1 means "no clip data": the delta stays identity.
			_mc_bind.append([-1, i, "", Quaternion.IDENTITY])


## How far down the hierarchy a bone sits. The mocap write is sorted by this so a
## child's global pose is composed from a parent that is already updated.
func _depth(idx: int) -> int:
	var d := 0
	var p := skel.get_bone_parent(idx)
	while p >= 0:
		d += 1
		p = skel.get_bone_parent(p)
	return d


## Ground speed a locomotion clip was authored for, in metres per second.
##
## This is the other half of foot contact. `player.gd` drives the body with
## `move_and_slide` at a speed taken from input; the clip below it has its own
## cadence baked in. Play them at different rates and the planted foot slides —
## the exact defect the procedural gait was fixed for (see `animate`, where
## cadence is derived so a planted foot stays planted).
##
## Measured for `Jog_Fwd`: one full cycle in 0.917 s, and its first and last frame
## agree to 0.5 deg, so it loops seamlessly and one cycle is one double step.
##
## `stride` is the distance covered by ONE CYCLE (both feet), which is what has to
## be measured off the clip's own root motion or supplied by the caller. Returns 0
## when the clip length is unusable, meaning "no opinion" rather than a guess.
func clip_ground_speed(stride: float = 1.9) -> float:
	if _mc_clip == null:
		return 0.0
	var dur := _mc_clip.length
	if dur < 0.05:
		return 0.0
	return stride / dur


## Playback rate that makes the clip's feet keep up with `speed`.
##
## Clamped to a sane band: a rate of 0.4 or 2.5 stops reading as a walk and starts
## reading as a bug, so outside it the caller should pick a different clip
## (walk -> jog -> sprint) rather than stretch this one.
func rate_for_speed(speed: float, stride: float = 1.9) -> float:
	var base := clip_ground_speed(stride)
	if base <= 0.01:
		return 1.0
	return clampf(speed / base, 0.55, 1.9)


## Stop the mocap layer and hand the bones back to the procedural path.
func stop_mocap() -> void:
	mocap_action = ""
	_mc_clip = null
	_mc_lib = null
	_mc_bind.clear()
	_mc_prev.clear()
	_mc_acc.clear()
	_mc_want_blend = 0.0


# ---------------------------------------------------------------------------
#  BVH motion capture (cutscenes)
# ---------------------------------------------------------------------------
# The second clip format, and the one the cutscene director drives. Everything
# else in this file plays an `AnimationLibrary` clip whose per-bone rotations
# were authored for a Godot skeleton; a .bvh is a raw capture of a real actor,
# with its own joint tree, its own units and its own rest pose. The transfer is
# in `bvh_retarget.gd` — world-space deviation, same formula as the library
# path, for the same reason (the two rest poses disagree by up to 180 degrees
# and a local rotation cannot cross that).
#
# WHY A CUTSCENE WANTS THIS AT ALL. The procedural path synthesizes; that is why
# it reads as "alive" but never as "a person". Motion capture carries weight
# shift, overlap, and the small asymmetries that make a body read as human —
# and a story beat is exactly where a viewer looks closely enough to notice the
# difference. Gameplay keeps the procedural pose (it has to answer to input, to
# IK, to aiming); a cutscene hands the body to the capture and takes it back
# afterwards, blending both ways so nothing snaps.

## Active BVH capture, or null when the procedural path owns the body.
var _bvh_clip = null
var _bvh_plan = null
var _bvh_time := 0.0
var _bvh_speed := 1.0
## Capture driving the body, 0..1, eased. Independent of `_mc_blend` so a
## cutscene can start while an action clip is still fading out.
var _bvh_blend := 0.0
var _bvh_want_blend := 0.0
var _bvh_loop := false
var _bvh_pose_scale := 1.0
var _bvh_path := ""


## Load a .bvh and hand the body to it over `blend_time` seconds.
##
## Returns false (and changes nothing) when the file cannot be read or when it
## maps fewer than 8 standard slots — a capture with no usable skeleton would
## otherwise take ownership of the body and then animate nothing, which is
## indistinguishable from a freeze.
func play_bvh(path: String, blend_time := 0.35, loop := false) -> bool:
	# EARLY OUT ON THE SAME CLIP, and this is load-bearing, not an optimisation.
	# Callers ask for a performance once per state change but run their update
	# every frame; without this, `director.gd` re-parsed a 1.4 MB CMU file,
	# rebuilt the retarget plan and reset the playhead to 0 sixty times a
	# second, so the clip never advanced past its first frame.
	if path == _bvh_path and _bvh_plan != null and _bvh_want_blend > 0.5:
		return true
	var clip = BVHLoaderClass.load_from_file(path)
	if clip == null or clip.joints.is_empty() or clip.motion_data.is_empty():
		return false

	var res: Dictionary = Humanoid.resolve(skel)
	var map: Dictionary = {}
	for slot in res.keys():
		var bi := skel.find_bone(String(res[slot]))
		if bi >= 0:
			map[slot] = bi
	if map.size() < 8:
		return false

	var plan = BVHRetargetClass.create_plan(clip, skel, map)
	if plan.bvh_to_bone.size() < 8:
		return false

	_bvh_clip = clip
	_bvh_plan = plan
	_bvh_time = 0.0
	_bvh_speed = 1.0
	_bvh_loop = loop
	_bvh_path = path
	_bvh_want_blend = 1.0
	# Same size correction the library path makes, and for the same reason: a
	# capture shot on a 1.80 m actor over-swings a 1.45 m body. Mike is the
	# shortest hero here, so this is not a corner case.
	_bvh_pose_scale = clampf(height / 1.80, 0.55, 1.0)
	if _bvh_blend <= 0.001:
		_bvh_blend = 0.0
	# The library layer and the capture layer both write global pose overrides;
	# whichever runs last wins. Release the library layer explicitly rather than
	# letting two blends fight over the same bones.
	if _mc_clip != null:
		_mc_want_blend = 0.0
	return true


## Hand the body back to the procedural path over `blend_time` seconds.
func stop_bvh(blend_time := 0.35) -> void:
	_bvh_want_blend = 0.0
	# blend_time is honoured by the ease rate below, which is why it is not used
	# directly here: `_update_bvh` lerps toward the target every frame.
	if blend_time <= 0.001:
		_bvh_blend = 0.0
		_clear_bvh_overrides()
		_bvh_plan = null
		_bvh_clip = null


## Stretch the capture so it covers `seconds` of screen time.
##
## Clamped at both ends on purpose. Below MIN_SPEED a take has to be squeezed so
## hard that its gestures read as agitated; above 1.0 it is slowed past the point
## where the feet stop matching the ground. Anything outside the window is better
## served by picking a different take than by stretching this one.
const BVH_MIN_SPEED := 0.55
const BVH_MAX_SPEED := 1.0

func set_bvh_speed_for(seconds: float) -> void:
	var d := bvh_duration()
	if d <= 0.001 or seconds <= 0.001:
		_bvh_speed = 1.0
		return
	_bvh_speed = clampf(d / seconds, BVH_MIN_SPEED, BVH_MAX_SPEED)


## Seconds of screen time this capture can cover when stretched within limits.
func bvh_fit_seconds() -> float:
	var d := bvh_duration()
	return 0.0 if d <= 0.001 else d / BVH_MIN_SPEED


func bvh_playing() -> bool:
	return _bvh_plan != null and _bvh_blend > 0.004


func bvh_duration() -> float:
	return BVHRetargetClass.playable_duration(_bvh_plan)


func bvh_progress() -> float:
	var d := bvh_duration()
	return 0.0 if d <= 0.0 else clampf(_bvh_time / d, 0.0, 1.0)


func _clear_bvh_overrides() -> void:
	if _bvh_plan != null:
		for b in _bvh_plan.bvh_to_bone.values():
			skel.set_bone_global_pose_override(int(b), Transform3D(), 0.0, false)


## Advance the capture and write it as global pose overrides.
##
## Overrides, not `set_bone_pose_rotation`: the procedural pass has already
## written absolute overrides this frame, and a weighted override BLENDS between
## them and the capture. That is what makes the transition in and out smooth
## instead of a pop on the first frame.
func _update_bvh(dt: float) -> void:
	if _bvh_plan == null:
		return
	_bvh_blend = lerpf(_bvh_blend, _bvh_want_blend, Humanoid.ease_w(dt, 6.0))
	if _bvh_blend < 0.004 and _bvh_want_blend <= 0.0:
		_clear_bvh_overrides()
		_bvh_plan = null
		_bvh_clip = null
		_bvh_blend = 0.0
		return
	var dur := maxf(bvh_duration(), 0.01)
	# SPEED IS SET BY THE CALLER, not left at 1.0, and this is what makes a short
	# capture usable under a long line. The story beats are 2.7-3.8 s of gesture
	# while a spoken line runs 4-9 s; played at 1.0 the body would gesture for
	# three seconds and then stand frozen for the rest of the sentence, which is
	# the same "held still for two seconds at a time" defect the captured clips
	# were brought in to fix. `set_bvh_speed` below stretches (or gently
	# compresses) the take to fill the line. Stretching past about 0.85x is
	# refused in the caller, not here, so a take cannot be slowed into slow
	# motion with the wrong weight on the feet.
	_bvh_time += dt * _bvh_speed
	if _bvh_loop:
		_bvh_time = fmod(_bvh_time, maxf(dur, 0.001))
	elif _bvh_time >= dur:
		# Hold the last frame rather than snapping back to frame 0. A cutscene
		# asks for the final pose; the caller stops the capture when it is done.
		_bvh_time = dur
	var poses: Dictionary = BVHRetargetClass.global_poses(_bvh_plan, _bvh_time, _bvh_pose_scale)
	if poses.is_empty():
		return
	# The MOUTH is not in a capture without face data, and `_solve_jaw` ran
	# before this layer. Re-solve it on top so dialogue still moves.
	for b in poses.keys():
		skel.set_bone_global_pose_override(int(b), poses[b] as Transform3D, _bvh_blend, true)


## Advance the clip and write it into the skeleton, weighted by the blend.
##
## The skeleton write is an OVERRIDE at `_mc_blend`, which is what lets the two
## systems coexist: the procedural pass has already written absolute global
## overrides this frame, and an override at a lower weight blends between them
## and the clip's pose instead of replacing it outright.
func _update_mocap(dt: float) -> void:
	if _bvh_plan != null:
		return  # a cutscene is driving the body; see play_bvh
	# THE SIZE CORRECTION IS APPLIED TWICE. `_mc_weight_scale` is `ratio^2` and
	# `_mc_pose_scale` is `ratio`, and both are about the same body — for mike
	# (1.45 m) that is blend 0.649 and pose 0.806, so `_mc_blend` NEVER reaches
	# 1.0 even at `_mc_want_blend = 1.0`. The clip is therefore permanently
	# half-blended with the procedural pose underneath it: the downloaded idle is
	# always fighting the synthetic legs, which is a large part of why the motion
	# read as "wrong" rather than as wrong-by-20%. The pose scale is the one that
	# carries the intent (it reduces the SWING), so the weight keeps its full
	# authority and the ratio lives only in `_mc_pose_scale`.
	_mc_blend = lerpf(_mc_blend, _mc_want_blend, Humanoid.ease_w(dt, 5.0))
	if _mc_clip == null or _mc_blend < 0.004:
		if _mc_clip != null and _mc_blend < 0.004:
			# Let go entirely: leaving a 0.004-weight override on 56 bones is a
			# measurable cost for no visible gain.
			for p in _mc_bind:
				skel.set_bone_global_pose_override(int(p[1]), Transform3D(), 0.0, false)
		return
	var dur := maxf(_mc_clip.length, 0.01)
	_mc_time = fmod(_mc_time + dt * _mc_speed, dur)

	# WORLD-SPACE deviation, computed on the library's own skeleton.
	#
	# Per-bone local transfer was tried three times and failed each time in a
	# different visible way — a doubled rest rotation (limbs at 180 deg), a
	# parent-less global rest (hands stranded beside the sleeves, jaw detached
	# from the neck), and a right-multiplied correction (thighs splayed wide).
	# All three share one cause: a bone-local rotation is expressed in a frame
	# that the source and target do not share. Measured, the two rigs' rest local
	# rotations differ by a mean of 75.9 deg and up to 180 deg on the legs.
	#
	#   deviation(now) = source_global(now) * source_global(rest)^-1
	#
	# is expressed in WORLD axes, so the same rotation is the same physical motion
	# on either rig. Applying it on the left of the target's own global rest —
	# `target_global_rest * deviation` — transfers the motion without importing a
	# single one of the source's bone orientations.
	#
	# Forward kinematics on the library's skeleton also means bones with no track
	# still move: a jaw under a turning head inherits the turn instead of being
	# left behind with a gap.
	var lib := _mc_lib_name
	var now := AnimLib.animated_globals(lib, _mc_clip, _mc_time)
	if now.is_empty():
		# No model in the library (the .res form). Nothing can be done about the
		# frame mismatch, so fall back to local deltas for whatever it does carry.
		_local_fallback()
		return
	var rest := AnimLib.rest_globals(lib)
	for p in _mc_bind:
		var d := int(p[1])
		var key := String(p[2])
		var grest := skel.get_bone_global_rest(d)
		var parent := skel.get_bone_parent(d)
		if key == "" or not now.has(key) or not rest.has(key):
			# No clip data for this bone: it still has to be CARRIED by its parent,
			# or it is left frozen where the procedural pass put it while its parent
			# travels away. Measured symptom this fixes: the synthesized jaw sat
			# below the neck with a visible gap whenever a clip turned the head.
			#
			# "Carried" means keep this bone's own rest orientation RELATIVE to its
			# parent. The parent's override is already written (bind is parent-first).
			if parent < 0:
				continue
			var pg0 := skel.get_bone_global_pose(parent)
			var rel := skel.get_bone_global_rest(parent).basis.inverse() * grest.basis
			var basis0 := pg0.basis * rel
			var at0 := pg0 * (skel.get_bone_global_rest(parent).affine_inverse() * grest.origin)
			skel.set_bone_global_pose_override(d, Transform3D(basis0, at0), _mc_blend, true)
			continue
		var dev: Quaternion = (now[key] as Quaternion) * (rest[key] as Quaternion).inverse()
		# Shorter body, smaller swing. Slerping toward identity keeps the deviation
		# in world axes, which is the only place it is meaningful (see play_action).
		if _mc_pose_scale < 0.999:
			dev = Quaternion.IDENTITY.slerp(dev, _mc_pose_scale)
		# Rotate the deviation into the target's rest frame first — see
		# `_align_to_source`. Without this the source's T-posed arms drive these
		# A-posed ones 45 degrees too far inward and the hands cross the midline.
		var align: Quaternion = p[3]
		if align != Quaternion.IDENTITY:
			dev = dev * align
		var bname := skel.get_bone_name(d)

		# TLOU Look-At overlay on neck and head during mocap playback
		if (bname.begins_with("head") or bname.begins_with("neck")) and look_at_weight > 0.01 and look_at_target != Vector3.ZERO:
			var head_wpos: Vector3 = global_position + skel.get_bone_global_pose(d).origin
			var to_target: Vector3 = (look_at_target - head_wpos).normalized()
			var cur_fwd: Vector3 = (global_transform.basis * grest.basis * Vector3(0, 0, 1)).normalized()
			if cur_fwd.dot(to_target) > 0.2:
				var head_rot := Quaternion(cur_fwd, to_target)
				var clamped_rot := Quaternion.IDENTITY.slerp(head_rot, clampf(look_at_weight * (0.65 if bname.begins_with("head") else 0.35), 0.0, 0.75))
				dev = clamped_rot * dev

		var basis := Basis(dev) * grest.basis
		var at := grest.origin
		if parent >= 0:
			var pg := skel.get_bone_global_pose(parent)
			at = pg * (skel.get_bone_global_rest(parent).affine_inverse() * grest.origin)
		skel.set_bone_global_pose_override(d, Transform3D(basis, at), _mc_blend, true)


## Local-space transfer, used only when the library ships without a model.
##
## THIS PATH USED TO COLLAPSE THE SKELETON. It wrote
## `Transform3D(Basis(q) * global_rest.basis, global_rest.origin)` — a LOCAL clip
## rotation composed onto a GLOBAL rest basis (a space mix), with the origin
## pinned to the bone's own REST origin so no joint could ever translate. It is
## reachable in production: `shooterl.res` ships 180 clips with no accompanying
## `.glb`, so `AnimLib.animated_globals()` returns {} and every weapon/aim/getup
## action lands here. Measured on hopper playing `aim_rifle`: 53 of 85 bound
## joints sat exactly at their rest origin and the forearm shrank from 0.3167 m
## to 0.1221 m — the limb concertinas and stays welded to the rest skeleton while
## the torso rotates.
##
## The fix is the same world-carry the normal path uses, computed by hand:
## accumulated parent-first, `carried = parent_new * parent_rest^-1 * my_rest`,
## then the clip's rest-relative deviation applied in MY OWN local frame. No
## joint is pinned, nothing is left behind, and no global basis is composed onto
## a local rotation.
##
## The accumulation is manual on purpose: `get_bone_global_pose()` reports the
## PREVIOUS frame's value for a bone whose override was written this frame, so a
## child reading its parent that way lags one frame and the limb shears.
func _local_fallback() -> void:
	var delta: Dictionary = {}
	for p in _mc_bind:
		var t := int(p[0])
		var d := int(p[1])
		if t < 0:
			delta[d] = Quaternion.IDENTITY
		else:
			delta[d] = AnimLib.sample(_mc_clip, t, _mc_time)
	var world: Dictionary = {}
	for i in skel.get_bone_count():
		var grest := skel.get_bone_global_rest(i)
		var parent := skel.get_bone_parent(i)
		var pgn := Transform3D.IDENTITY
		var pgr := Transform3D.IDENTITY
		if parent >= 0:
			pgr = skel.get_bone_global_rest(parent)
			pgn = world.get(parent, pgr) as Transform3D
		var carried: Transform3D = pgn * pgr.affine_inverse() * grest
		var basis := carried.basis
		if delta.has(i):
			# `q` is the source bone's local rotation, which already includes its
			# rest pose. Taking the rest-relative part keeps this bone's own rest
			# orientation relative to the carried frame, so a bone the clip does
			# not move stays on its modelled axis instead of snapping to the
			# parent's.
			var rl := skel.get_bone_rest(i).basis.get_rotation_quaternion()
			var dv: Quaternion = rl.inverse() * (delta[i] as Quaternion)
			basis = carried.basis * Basis(dv)
		world[i] = Transform3D(basis, carried.origin)
		skel.set_bone_global_pose_override(i, Transform3D(basis, carried.origin),
			_mc_blend, true)


## Grip state for the hands.
##
## `hold_on` says a hand is on the gun, but the RIGHT hand is the only one that
## is always on a grip: the left only comes up when the fore-end is actually
## within reach (see weapon.gd — a scaled-down shotgun's fore-end is beyond a
## child's arm). So the curl is decided per side, and a hero with empty hands
## keeps relaxed fingers instead of clenching into a fist all the way down the
## street.
func _update_fingers(dt: float) -> void:
	if fingers.is_empty():
		return
	var want_r := 0.85 * _hold_blend
	# The left hand curls only when weapon.gd actually asked it to come up to the
	# fore-end. It publishes a ZERO target when the fore-end is out of reach, and
	# a left hand that clenches around nothing reads worse than an open one.
	var want_l := 0.85 * _hold_blend if hold_l != Vector3.ZERO else 0.0
	_curl_r = lerpf(_curl_r, want_r, Humanoid.ease_w(dt, 10.0))
	_curl_l = lerpf(_curl_l, want_l, Humanoid.ease_w(dt, 10.0))
	Humanoid.set_curl(skel, fingers, {"l": _curl_l, "r": _curl_r})


## Convert a GRIP POINT into a WRIST target.
##
## The rig holds objects by the palm, but its hand bone is the wrist: solving the
## grip point straight onto the hand bone puts the wrist where the palm should
## be and leaves the whole hand hanging under the gun. Pull the target back
## along the shoulder->grip line by the palm length, so the palm centre lands on
## the grip and the fingers curl over it.
func _wrist_for(side: String, grip: Vector3, bore := Vector3.ZERO) -> Vector3:
	var g: Dictionary = arm_geo.get(side, {})
	if g.is_empty():
		return grip
	var sh: Vector3 = g["root"]
	var palm: float = float(g.get("palm", 0.09))
	# The wrist sits BEHIND the palm along the direction the hand bone points.
	# Pulling back along the shoulder->grip line instead (the first version) put
	# the wrist on the grip and the palm one hand-length further forward and
	# BELOW the gun, so the render showed the hero carrying the shotgun flat on
	# an open upturned palm. `_aim_hand` already decides where the hand points;
	# use that same direction here so the palm centre lands on the grip.
	var dir := _hand_dir(side, grip - sh, bore)
	# The published grip point is ON THE BORE, i.e. the rod's centre line. For the
	# SUPPORT hand that means the palm is buried in the fore-end/magazine tube, and
	# `probe_grip_offset.gd` showed the fingertips only reach the surface once the
	# palm is lifted out by roughly the rod's radius: hopper's worst digit went
	# 0.056 m -> 0.007 m and eleven's 0.052 m -> 0.011 m at a 0.020 m lift.
	# The trigger hand is NOT lifted: its surface lies 0.029 m the other way (see
	# PALM_LIFT), and lifting it too made hopper's right hand worse, 0.034 -> 0.048.
	var off := _palm_normal(side, bore) * PALM_LIFT if side == "l" else Vector3.ZERO
	return grip - off - dir.normalized() * palm


## Where this hand points, from the same rule `_aim_hand` uses. Kept in one place
## so the wrist solve and the bone orientation can never disagree: when they did,
## the wrist landed on the grip and the palm ended up a hand-length past it.
func _hand_dir(side: String, fallback: Vector3, bore := Vector3.ZERO) -> Vector3:
	var b := bore if bore != Vector3.ZERO else fallback
	if b.length() < 1e-4:
		return Vector3.ZERO
	b = b.normalized()
	var inward := Vector3(1.0, 0.0, 0.0) if side == "r" else Vector3(-1.0, 0.0, 0.0)
	var x := inward - b * inward.dot(b)
	if x.length() < 1e-3:
		x = inward
	x = x.normalized()
	if side == "r":
		x = -x
	var y := b * cos(GRIP_DROOP) + Vector3(0.0, -1.0, 0.0) * sin(GRIP_DROOP)
	y = y - x * y.dot(x)
	if y.length() < 1e-4:
		return fallback.normalized()
	return y.normalized()


## Pelvis drop for this gait blend; the smaller of the two legs' rest heights.
func _crouch_for(spr: float) -> float:
	# The `0.6` seed used to be a hard ceiling, which made this return
	# `0.6 * CROUCH_WALK = 0.078 m` on EVERY rig — mike's legs are 0.845 m and
	# eleven's 0.895 m, so a constant that ignores the leg it is bending is not
	# a proportion of anything. Seed from the rig's own leg instead; the cap only
	# exists to keep a pathological import from crouching to the floor.
	var dy := 0.9
	for k in leg_geo:
		dy = minf(dy, float((leg_geo[k] as Dictionary)["dy"]))
	return dy * lerpf(CROUCH_WALK, CROUCH_RUN, spr)


## Put a hand at `target`, elbow pointing out and slightly back.
##
## The chain lengths come from the rig's own arm, per side: the old code solved
## both arms with the LEFT arm's segments, and hopper's right forearm is 13.9%
## longer than his left, so his right wrist sat ~3 cm inside the mesh.
func _place_arm(shoulder: Vector3, target: Vector3, side: String,
		hand_point := Vector3.ZERO) -> void:
	var g: Dictionary = arm_geo.get(side, {})
	if g.is_empty():
		return
	var sgn := 1.0 if side == "l" else -1.0
	# The elbow bends OUT and slightly BACK from the shoulder-hand line; pointing
	# the pole forward instead folds the forearm across the chest. With a weapon
	# in hand it tucks DOWN and in instead — a shooter's elbows hang under the gun,
	# and the outward pole flared both arms into a scarecrow pose on the
	# two-handed carry render.
	var pole := (Vector3(sgn * 0.35, -1.0, -0.28) if hand_point != Vector3.ZERO \
		else Vector3(sgn * 0.9, -0.25, -0.6)).normalized()
	var res := _solve_ik(shoulder, target, g["ua"], g["la"], pole)
	var mid: Vector3 = res[0]
	var end: Vector3 = res[1]
	_aim("upperarm_" + side, shoulder, mid - shoulder)
	_aim("lowerarm_" + side, mid, end - mid)
	# A hand reaching for something must POINT at it. Left at its rest direction
	# the hand kept hanging as if relaxed, so a solved two-handed grip still
	# rendered as two limp hands under the barrel — the wrists measured exactly on
	# the grip and the palms still pointed at the floor. `hand_point` is the thing
	# the hand is taking hold of.
	#
	# With NOTHING in hand the hand must continue the forearm. The fallback used to
	# be `along["hand_" + side]`, which is the bone's REST direction — and on the
	# three scans that rest direction is horizontal, straight out to the side,
	# because they were scanned in a T-pose. So every time the arm came down the
	# wrist was folded 90 degrees: the rendered hand is the flat salmon-coloured
	# cone jutting out of the hip in `probe_mocap_ab.gd`. Aiming it down the
	# forearm makes the wrist a straight continuation of the arm, which is what a
	# relaxed hand is.
	var want_hand := (end - mid)
	if want_hand.length() < 1e-4:
		want_hand = along.get("hand_" + side, Vector3.ZERO)
	if hand_point != Vector3.ZERO:
		var to_grip := hand_point - end
		if to_grip.length() > 1e-4:
			want_hand = to_grip.normalized()
	if want_hand != Vector3.ZERO:
		_aim("hand_" + side, end, want_hand)


## Hand targets for the three speaking styles, as fractions of each arm's own
## length. Returns {side: position} instead of writing the bones, so the caller
## can blend them against the hanging pose.
##
## Reach is capped at 78% of arm length: past that the elbow locks straight and
## the gesture reads as a zombie reach. The previous absolute targets were tuned
## on a 1.86 m scan and needed 136-188% of Mike's 0.25 m arm.
func _gesture_targets() -> Dictionary:
	var s := _seed * 0.37
	var out := {}
	var chest_y := 1.2
	for side in ["l", "r"]:
		var g: Dictionary = arm_geo.get(side, {})
		if not g.is_empty():
			chest_y = (g["root"] as Vector3).y
			break
	# Gesture offsets scale with the body, so the same pose reads on a 1.45 m
	# child and a 1.86 m adult.
	# u is the rig's arm length as a multiple of a 0.55 m reference arm. The seed
	# MUST be 0.0, not 1.0: starting at 1.0 and taking the max means u can never
	# come out below 1.0/0.55 = 1.82, so every rig was clamped to the 1.35 ceiling
	# and the lateral/forward offsets were magnified 2.25x on all of them. On Mike
	# (0.2465 m arm) that put the explain target at 120% of his reach: the elbow
	# sat straight (176.7 deg in 73% of frames) and the hands never reached the
	# pose, so the default hero gestured with two rigidly extended arms.
	var u := 0.0
	for k in arm_geo:
		u = maxf(u, float((arm_geo[k] as Dictionary)["len"]))
	if u <= 0.0:
		u = 0.55
	u = u / 0.55                      # 1.0 == a 0.55 m arm
	u = clampf(u, 0.6, 1.35)

	match _gesture:
		"command":
			# right hand jabs forward on the beat, left stays down at the side.
			# `beat * beat` on a half-rectified sine is flat for most of the cycle
			# (the same defect `dismiss` had), so a sample could land entirely in the
			# dead part: hopper measured 0.000 m of travel here. A full-range
			# oscillation with a squared accent keeps the hand moving on every frame
			# while the accent still reads as a jab.
			var beat := sin(_t * 1.6 + s) * 0.5 + 0.5
			var jab := beat * beat
			if arm_geo.has("r"):
				var gr: Dictionary = arm_geo["r"]
				var sh: Vector3 = gr["root"]
				var reach: float = float(gr["len"]) * 0.72
				out["r"] = sh + Vector3(
					0.06 * u + beat * 0.030 * u,
					-0.10 * u + beat * 0.055 * u,
					reach * (0.74 + 0.24 * jab) - 0.10 * u)
		"small":
			# hands low and close together in front of the waist
			var w := sin(_t * 2.2 + s)
			for side in ["l", "r"]:
				if not arm_geo.has(side):
					continue
				var g: Dictionary = arm_geo[side]
				var sh: Vector3 = g["root"]
				var sgn := 1.0 if side == "l" else -1.0
				out[side] = sh + Vector3(
					-sgn * 0.08 * u + w * 0.012 * u,
					-0.20 * u + w * 0.010 * u,
					float(g["len"]) * 0.55 + w * 0.012 * u)
		"point":
			# right arm out and forward, held. The pointing arm drifts on a slow
			# figure so it reads as held-not-frozen: 6 mm of travel measured before
			# this, which is below what anyone can see.
			if arm_geo.has("r"):
				var g2: Dictionary = arm_geo["r"]
				var sh2: Vector3 = g2["root"]
				var d2 := sin(_t * 1.1 + s) * 0.030 * u
				var d2x := cos(_t * 0.77 + s) * 0.024 * u
				out["r"] = sh2 + Vector3(
					-0.055 * u + d2x, -0.045 * u + d2, float(g2["len"]) * 0.78)
			if arm_geo.has("l"):
				var gl: Dictionary = arm_geo["l"]
				out["l"] = (gl["root"] as Vector3) + Vector3(
					0.03 * u, -0.26 * u, float(gl["len"]) * 0.30)
		"shrug":
			# both palms out and up at chest height, lifted on a slow beat — the
			# "I don't know" that every conversational character needs. The lift is
			# full-range and slow (a shrug is a deliberate beat, not a twitch), and
			# the hands also rotate outward with it by drifting apart laterally.
			var sh_b := (sin(_t * 1.35 + s) * 0.5 + 0.5)
			for side in ["l", "r"]:
				if not arm_geo.has(side):
					continue
				var g3: Dictionary = arm_geo[side]
				var sgn3 := 1.0 if side == "l" else -1.0
				out[side] = (g3["root"] as Vector3) + Vector3(
					sgn3 * (0.15 + 0.055 * sh_b) * u,
					-0.14 * u + sh_b * 0.075 * u,
					float(g3["len"]) * (0.44 + 0.05 * sh_b))
		"count":
			# right hand ticks off numbers up near the shoulder; left holds a low
			# open palm as the "list" — the two together read as enumeration
			if arm_geo.has("r"):
				var g4: Dictionary = arm_geo["r"]
				var tick := fmod(_t * 0.9 + s, 3.0)
				var lift := 0.045 * u * (1.0 - tick / 3.0)
				out["r"] = (g4["root"] as Vector3) + Vector3(
					-0.03 * u, 0.010 * u + lift, float(g4["len"]) * 0.52)
			if arm_geo.has("l"):
				var g4l: Dictionary = arm_geo["l"]
				out["l"] = (g4l["root"] as Vector3) + Vector3(
					0.10 * u, -0.16 * u, float(g4l["len"]) * 0.48)
		"wave":
			# right hand raised beside the head and swinging laterally; the left
			# stays down, so this reads as a greeting rather than a lecture
			if arm_geo.has("r"):
				var g5: Dictionary = arm_geo["r"]
				var sw := sin(_t * 3.4 + s) * 0.055 * u
				out["r"] = (g5["root"] as Vector3) + Vector3(
					-0.10 * u + sw, 0.13 * u, float(g5["len"]) * 0.40)
		"think":
			# right knuckles to the chin, elbow propped; the stillness is the point —
			# but measured 0.004 m of travel, which is indistinguishable from a
			# broken rig on screen. A slow head-tilt rhythm is what makes a held
			# hand read as thinking rather than as frozen.
			#
			# THE TARGET MUST BE BUILT FROM THE CHIN, NOT FROM THE SHOULDER. This
			# used `shoulder + (0, -0.30*u, len*0.36)`, which on hopper put the
			# knuckles at y 1.201 — the jaw's rest is 1.668, so the hand landed
			# 0.467 m BELOW the chin (carla 0.456, mike 0.469): below the clavicle,
			# pressed to the sternum. That is "my chest hurts", not "I am thinking",
			# and no amount of micro-motion fixes a pose aimed at the wrong bone.
			# Anchoring on the jaw keeps it correct on every height and on the
			# synthesized-jaw child rig alike.
			if arm_geo.has("r"):
				var g6: Dictionary = arm_geo["r"]
				var br := sin(_t * 0.9 + s) * 0.020 * u
				var bz := cos(_t * 0.9 + s) * 0.016 * u
				var chin: Vector3 = origin.get("jaw", origin.get("head",
					(g6["root"] as Vector3) + Vector3(0, 0.16, 0)))
				out["r"] = chin + Vector3(-0.015 * u, -0.045 * u + br, 0.055 * u + bz)
			if arm_geo.has("l"):
				var g6l: Dictionary = arm_geo["l"]
				out["l"] = (g6l["root"] as Vector3) + Vector3(
					0.02 * u, -0.34 * u, float(g6l["len"]) * 0.26)
		"open":
			# both arms opened wide and slightly forward — presenting a space or an
			# idea. Wider than `shrug`, and the hands stay below the shoulder.
			var op := sin(_t * 1.5 + s) * 0.045 * u
			var oy := sin(_t * 1.05 + s * 1.6) * 0.032 * u
			for side in ["l", "r"]:
				if not arm_geo.has(side):
					continue
				var g7: Dictionary = arm_geo[side]
				var sgn7 := 1.0 if side == "l" else -1.0
				out[side] = (g7["root"] as Vector3) + Vector3(
					sgn7 * (0.26 * u + op), -0.22 * u + oy,
					float(g7["len"]) * 0.40)
		"cross":
			# arms folded across the chest. Deliberately asymmetric heights so the
			# two forearms do not intersect: the right rides above the left.
			# A folded-arms pose is meant to be still, but a COMPLETELY still
			# skeleton is not a pose, it is a stopped animation: measured 0.000 m of
			# travel on all four rigs, which reads as a freeze. The breathing lift
			# here is small enough to keep the read and large enough to be alive.
			var br8 := sin(_t * 1.15 + s) * 0.028 * u
			var br8x := sin(_t * 0.83 + s * 1.7) * 0.020 * u
			if arm_geo.has("r"):
				var g8: Dictionary = arm_geo["r"]
				out["r"] = (g8["root"] as Vector3) + Vector3(
					0.11 * u + br8x, -0.20 * u + br8,
					float(g8["len"]) * (0.34 + 0.03 * br8 / maxf(u, 0.001)))
			if arm_geo.has("l"):
				var g8l: Dictionary = arm_geo["l"]
				out["l"] = (g8l["root"] as Vector3) + Vector3(
					-0.11 * u - br8x, -0.27 * u + br8,
					float(g8l["len"]) * (0.32 + 0.03 * br8 / maxf(u, 0.001)))
		"sweep":
			# right arm sweeps across the body and back, on a slow cycle — the
			# "all of this" gesture that frames a whole scene
			if arm_geo.has("r"):
				var g9: Dictionary = arm_geo["r"]
				var ph := sin(_t * 0.85 + s)
				out["r"] = (g9["root"] as Vector3) + Vector3(
					-0.20 * u + ph * 0.20 * u, -0.10 * u,
					float(g9["len"]) * (0.62 - 0.08 * ph))
			if arm_geo.has("l"):
				var g9l: Dictionary = arm_geo["l"]
				out["l"] = (g9l["root"] as Vector3) + Vector3(
					0.04 * u, -0.30 * u, float(g9l["len"]) * 0.28)
		"emphasize":
			# both hands chop down together on the beat; the shoulders carry the
			# accent. Used for a hard statement rather than a question.
			var eb := sin(_t * 2.6 + s)
			var chop := maxf(0.0, eb)
			for side in ["l", "r"]:
				if not arm_geo.has(side):
					continue
				var g10: Dictionary = arm_geo[side]
				var sgn10 := 1.0 if side == "l" else -1.0
				out[side] = (g10["root"] as Vector3) + Vector3(
					sgn10 * 0.09 * u, -0.14 * u - chop * 0.09 * u,
					float(g10["len"]) * (0.56 + 0.10 * chop))
		"dismiss":
			# the right hand flicks outward and away, once per cycle, then rests.
			# The flick used to be sync'd to `_t * 1.25` with a `pow(fl, 3)` that is
			# near zero for most of the cycle, so a short sample could land entirely
			# inside the flat part and measure 1 mm of travel — indistinguishable
			# from a dead rig. A continuous sweep with an accent on top keeps motion
			# in every frame while still reading as a dismissive flick.
			if arm_geo.has("r"):
				var g11: Dictionary = arm_geo["r"]
				var fl := sin(_t * 1.25 + s) * 0.5 + 0.5
				var kick2 := pow(fl, 2.0)
				out["r"] = (g11["root"] as Vector3) + Vector3(
					-0.05 * u - fl * 0.10 * u, -0.20 * u + fl * 0.045 * u,
					float(g11["len"]) * (0.48 + 0.16 * kick2))
		"beckon":
			# right hand at chest height pulling toward the body on a slow beat
			if arm_geo.has("r"):
				var g12: Dictionary = arm_geo["r"]
				var bc := sin(_t * 1.8 + s) * 0.5 + 0.5
				out["r"] = (g12["root"] as Vector3) + Vector3(
					-0.04 * u, -0.06 * u,
					float(g12["len"]) * (0.34 + 0.22 * bc))
		"nervous":
			# both hands fidget together at the waist, small and fast — the read is
			# unease, and it is the one gesture that must NOT be broad
			var f1 := sin(_t * 6.1 + s)
			var f2 := sin(_t * 4.7 + s * 1.3)
			for side in ["l", "r"]:
				if not arm_geo.has(side):
					continue
				var g13: Dictionary = arm_geo[side]
				var sgn13 := 1.0 if side == "l" else -1.0
				out[side] = (g13["root"] as Vector3) + Vector3(
					-sgn13 * 0.07 * u + f1 * 0.010 * u,
					-0.26 * u + f2 * 0.008 * u,
					float(g13["len"]) * 0.30)
		"nod":
			# a small affirmative: right hand lifts and settles on a slow beat, the
			# left stays down. Read at cutscene distance as agreement, not a wave.
			if arm_geo.has("r"):
				var g15: Dictionary = arm_geo["r"]
				var nb2 := sin(_t * 2.3 + s) * 0.5 + 0.5
				out["r"] = (g15["root"] as Vector3) + Vector3(
					-0.02 * u, -0.20 * u + nb2 * 0.045 * u,
					float(g15["len"]) * (0.40 + 0.10 * nb2))
			if arm_geo.has("l"):
				var g15l: Dictionary = arm_geo["l"]
				out["l"] = (g15l["root"] as Vector3) + Vector3(
					0.02 * u, -0.29 * u, float(g15l["len"]) * 0.28)
		"listen":
			# hands low and still, one hand resting on the other wrist: an attentive
			# listener instead of a second speaker gesturing into the void. Measured
			# 0.000 m of travel before this, i.e. a frozen skeleton rather than a
			# listening pose; the slow weight shift below is the difference.
			var ln := sin(_t * 1.05 + s)
			var ln2 := sin(_t * 0.71 + s * 1.4)
			if arm_geo.has("r"):
				var g14: Dictionary = arm_geo["r"]
				out["r"] = (g14["root"] as Vector3) + Vector3(
					0.02 * u + ln * 0.018 * u, -0.30 * u + ln2 * 0.022 * u,
					float(g14["len"]) * (0.30 + 0.03 * ln))
			if arm_geo.has("l"):
				var g14l: Dictionary = arm_geo["l"]
				out["l"] = (g14l["root"] as Vector3) + Vector3(
					-0.02 * u + ln2 * 0.016 * u, -0.29 * u + ln * 0.020 * u,
					float(g14l["len"]) * (0.32 + 0.03 * ln2))
		_:
			# both hands up, tracing slow circles in front of the chest
			var c1 := sin(_t * 1.9 + s)
			var c2 := cos(_t * 1.4 + s)
			for side in ["l", "r"]:
				if not arm_geo.has(side):
					continue
				var g: Dictionary = arm_geo[side]
				var sh: Vector3 = g["root"]
				var sgn := 1.0 if side == "l" else -1.0
				out[side] = sh + Vector3(
					sgn * (0.13 * u + c1 * 0.03 * u),
					-0.08 * u + c2 * 0.03 * u,
					float(g["len"]) * 0.62 + c1 * 0.02 * u)
	return out


## The jaw opens about its pivot. Written as a LOCAL pose rotation, so the chin
## rides whatever the head is doing.
##
## This used to go through `_aim`, which writes an ABSOLUTE global override pinned
## to `origin["jaw"]` — the jaw's REST position. Under the procedural path the head
## barely moves, so nobody noticed. With a downloaded clip driving the head, the
## jaw's pivot and orientation stayed at rest while the skull turned: the chin
## peeled away from the face. Measured cause, not a guess: `_aim` writes
## `Transform3D(basis, origin["jaw"])` with weight 1.0.
##
## A child bone inherits its parent automatically, so a local rotation is the
## correct shape for this and needs no absolute position at all.
##
## THE POSE ROTATION MUST BE COMPOSED ONTO THE REST, NOT REPLACED BY IT. This was
## the open-mouth-at-rest bug, and it was found by rendering the raw .glb and then
## walking one stage of the load path at a time (`probe_raw_mouth.gd`,
## `probe_mouth_stage.gd`):
##
##   raw .glb, no rig code        hopper: lips CLOSED, a normal smiling face
##   after Rig.build()            pose == rest on every bone, mouth closed
##   after ONE animate() tick     jaw pose rotation 110.1 deg -> 0.0 deg,
##                                jaw tip 9.3 cm up, lips torn open over the teeth
##
## `set_bone_pose_rotation` REPLACES the bone's local orientation; it does not add
## to it. The imported crowd rigs author the jaw's local rest rotation at 110.1
## deg, so writing the open-delta in its place zeroed the jaw's own orientation and
## swung the chin into the cheekbones. mike escaped it only because his jaw is
## synthesized with a rest local rotation that happens to conjugate to the same
## result — one character looked right, three did not, which is exactly the shape
## of a bug that hides behind a single test subject.
##
## The target is a rig-space rotation of the bone's GLOBAL basis, and a local pose
## is expressed relative to the parent's, so the rotation is conjugated by the
## PARENT's global basis and then premultiplied onto the rest:
##
##   pose = (P^-1 * Basis(q_rig) * P) * rest_local
##
## `get_bone_global_pose` does include the mocap overrides here (measured: the
## head reads 1.582 on a 1.644 rest while it is being aimed), so P is the parent's
## effective frame and the mouth opens downward in the head's frame however the
## head is turned.
func _solve_jaw() -> void:
	var idx := skel.find_bone(_bn("jaw"))
	if idx < 0 or not origin.has("jaw") or not along.has("jaw"):
		return
	var closed: Vector3 = along["jaw"]
	# A ROTATION ABOUT THE SIDE AXIS BY AN ANGLE THAT PRODUCES A KNOWN TRAVEL.
	#
	# The old direction blend `(closed + down * _jaw * 1.45).normalized()` did not
	# produce an angle proportional to `_jaw`: the angle between `closed` and the
	# result depends on how far `closed` already points down, so one driver opened
	# a steeply-hanging jaw far more than a forward-pointing one. That is why the
	# four rigs landed on 31.6 / 66.9 / 38.6 / 54.3 mm from the same `_jaw`
	# (`probe_jaw_travel.gd`) — and 66.9 mm is a yawn. Instead, convert the wanted
	# tip travel into an angle through the measured jaw length,
	# `theta = asin(travel / length)`, and build the rotation explicitly about the
	# lateral axis, so opening DOWN is geometry rather than a blend direction.
	var want := _jaw * JAW_TRAVEL
	var theta := asin(clampf(want / maxf(_jaw_len, 0.02), 0.0, 0.999))
	# Lateral axis: the rig's X for a face that looks down +Z, derived from the
	# jaw's own horizontal direction so it holds for a model authored facing -Z.
	var fwd_flat := Vector3(closed.x, 0.0, closed.z)
	if fwd_flat.length() < 0.01:
		fwd_flat = Vector3(0, 0, 1)
	var side := fwd_flat.normalized().cross(Vector3.UP)
	if side.length() < 0.01:
		side = Vector3(1, 0, 0)
	side = side.normalized()
	# Rotating about `side` by +theta must move the tip DOWN; measure which sign
	# does that instead of assuming a handedness.
	if (Basis(side, theta) * closed).y > closed.y:
		theta = -theta
	# `closed` and the rotation are both in skeleton space, so q_rig rotates the
	# bone's global basis.
	var q_rig := Quaternion(side, theta)
	var parent := skel.get_bone_parent(idx)
	var p_basis := Basis()
	if parent >= 0:
		p_basis = skel.get_bone_global_pose(parent).basis
	var q_local := (p_basis.inverse() * Basis(q_rig) * p_basis).get_rotation_quaternion()
	var rest_q := skel.get_bone_rest(idx).basis.get_rotation_quaternion()
	skel.set_bone_pose_rotation(idx, q_local * rest_q)
	# Drop any absolute override left on the jaw or its tip. The mocap layer no
	# longer writes them (see _drive_descendants), but an override from an earlier
	# frame would still mask the local rotation.
	for n in [_bn("jaw"), "jaw_end"]:
		var j := skel.find_bone(n)
		if j >= 0:
			skel.set_bone_global_pose_override(j, Transform3D(), 0.0, false)


## Advance the lip driver one step and solve it.
##
## Split out of `_solve_jaw` because the two things are different: this one is
## TIME (what the mouth should be doing now), the other is GEOMETRY (where the
## bone has to sit so that it does it). Keeping them together made the solver
## recursive and left the driver without a `dt`.
func _update_jaw(dt: float) -> void:
	if _speaking:
		var a := sin(_t * 17.0 + _seed) * 0.5 + 0.5
		var b := sin(_t * 11.3 + _seed * 1.7) * 0.5 + 0.5
		var c := sin(_t * 23.7 + _seed * 0.6) * 0.5 + 0.5
		var syllable := pow(a * 0.55 + b * 0.3 + c * 0.15, 1.7)
		# The slow envelope dips to 0.24 at its trough. With the old 0.16 floor
		# that multiplied down to almost nothing, and a short line — Mike's
		# "那不是化工厂吗？" is two seconds — could land entirely inside a trough
		# and play with the mouth apparently shut. Flooring after the envelope,
		# not before, keeps every syllable visible across a whole line.
		var envelope := 0.78 + 0.22 * sin(_t * 1.35 + _seed * 0.3)
		_jaw_target = clampf(maxf(0.42, syllable) * envelope, 0.0, 1.0)
	else:
		_jaw_target = 0.0
	_jaw = lerpf(_jaw, _jaw_target, Humanoid.ease_w(dt, 20.0))
	_solve_jaw()
	

## Force the jaw to a given open amount and solve it. Used by the capture tools
## to photograph the mouth at a known position; the animation itself goes through
## `_update_jaw` instead.
func hold_jaw(amount: float) -> void:
	_jaw = clampf(amount, 0.0, 1.0)
	_jaw_target = _jaw
	_solve_jaw()


## Choose the speaking style. The gesture is held until another one is set, so a
## listener keeps gesturing through every line of a conversation.
func play_gesture(g: String) -> void:
	if g != "":
		_gesture = g


func head_position() -> Vector3:
	if origin.has("head"):
		var idx := skel.find_bone(_bn("head"))
		if idx >= 0:
			return skel.global_transform * skel.get_bone_global_pose(idx).origin
	return global_position + Vector3(0, height * 0.92, 0)


func chest_position() -> Vector3:
	if origin.has("spine_03"):
		var idx := skel.find_bone(_bn("spine_03"))
		if idx >= 0:
			return skel.global_transform * skel.get_bone_global_pose(idx).origin
	return global_position + Vector3(0, height * 0.72, 0)


func reset_pose() -> void:
	if skel:
		skel.clear_bones_global_pose_override()


## ---------------------------------------------------------------------------
##  Physical Sweat, Mud Stains & Wardrobe Fitting System (GTA / TLOU Standard)
## ---------------------------------------------------------------------------

func _init_sweat_and_mud() -> void:
	_mesh_materials.clear()
	var mesh_inst := _find_mesh_instance(self)
	if mesh_inst == null:
		return
	var mesh := mesh_inst.mesh
	if mesh == null:
		return
	for s in mesh.get_surface_count():
		var mat = mesh_inst.get_active_material(s)
		if mat is StandardMaterial3D:
			var dyn_mat := mat.duplicate() as StandardMaterial3D
			mesh_inst.set_surface_override_material(s, dyn_mat)
			_mesh_materials.append(dyn_mat)


func _update_sweat_and_mud(dt: float, speed: float) -> void:
	# Running fast (> 3.5 m/s) increases physical exertion and sweat accumulation
	if speed > 3.5:
		sweat_amount = minf(1.0, sweat_amount + dt * 0.08)
		# Fast running on ground splashes mud onto trousers
		if not in_water:
			mud_amount = minf(1.0, mud_amount + dt * 0.12)
	else:
		# Slow natural sweat dissipation
		sweat_amount = maxf(0.0, sweat_amount - dt * 0.02)

	# Stepping or jumping into water automatically cleans mud and cools down
	if in_water:
		mud_amount = maxf(0.0, mud_amount - dt * 1.5)
		sweat_amount = maxf(0.0, sweat_amount - dt * 0.5)

	# Apply shader/material properties to simulate specular wetness (sweat) and dark mud splatters
	for mat in _mesh_materials:
		if mat is StandardMaterial3D:
			# Sweat increases surface glossiness/specular and reduces roughness
			mat.roughness = clampf(0.85 - sweat_amount * 0.55, 0.20, 0.90)
			# Mud applies a dirty brownish splatter tint
			if outfit_id == "default":
				if mud_amount > 0.01:
					var mud_tint := Color(0.32, 0.22, 0.14).lerp(Color.WHITE, 1.0 - mud_amount * 0.65)
					mat.albedo_color = mud_tint
				else:
					mat.albedo_color = Color.WHITE


## Change outfit in clothing boutique: JK Sailor Suit, White Tights, or Casual
func equip_outfit(new_outfit: String, gender := "female") -> void:
	outfit_id = new_outfit
	outfit_gender = gender
	mud_amount = 0.0 # Clean fresh clothes upon fitting
	var tex_jk = _load_runtime_texture("res://assets/people/nancy_jk_sailor_dif.png")
	var tex_wt = _load_runtime_texture("res://assets/people/nancy_white_tights_dif.png")
	var tex_def = load("res://assets/people/nancy_rp_carla_rigged_001_dif.jpg") as Texture2D
	for mat in _mesh_materials:
		if mat is StandardMaterial3D:
			match outfit_id:
				"jk_sailor":
					# High-end Japanese JK Sailor Uniform: Navy bodice with clean white collar and pleated skirt
					if tex_jk:
						mat.albedo_texture = tex_jk
					mat.albedo_color = Color(1.0, 1.0, 1.0)
					mat.roughness = 0.52
				"white_tights":
					# Pristine Japanese White Silk/Nylon Tights with soft satin sheen
					if tex_wt:
						mat.albedo_texture = tex_wt
					mat.albedo_color = Color(1.0, 1.0, 1.0)
					mat.roughness = 0.28
				"casual", _:
					if tex_def:
						mat.albedo_texture = tex_def
					mat.albedo_color = Color.WHITE
					mat.roughness = 0.85


func _load_runtime_texture(path: String) -> Texture2D:
	var global_p := ProjectSettings.globalize_path(path)
	if not FileAccess.file_exists(global_p):
		return null
	var img := Image.new()
	var err := img.load(global_p)
	if err == OK:
		return ImageTexture.create_from_image(img)
	return null


