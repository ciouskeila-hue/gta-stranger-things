class_name AnimLib
extends RefCounted
## Plays downloaded motion-capture and animation-library clips on any project rig.
##
## WHY THIS EXISTS
##
## The project's characters were animated procedurally — rig.gd synthesizes a gait,
## a gesture, a jaw curve. That reads as "alive" but it will never read as
## "motion-captured". Real libraries have thousands of authored clips and the user
## asked for the richest ones; this is the plumbing that gets them onto a rig.
##
## WHAT WAS MEASURED, AND WHAT IT MEANS
##
## Four sources were downloaded and scored against `SkeletonProfileHumanoid`, the
## 56-slot contract `humanoid.gd` already implements:
##
##   Quaternius UAL2    43 clips   53/56   CC0
##   KayKit Rig_Medium 139 clips   17/56   CC0   (no fingers, no clavicles, no neck)
##   Godot4 OpenAnimLib 301 clips  56/56   no licence file — Mixamo-derived
##   CMU mocap        2548 clips   22/56   free for commercial use, BVH
##
## KayKit's 139 clips are numerous but its skeleton fills only 17 slots: played on
## a 56-slot character it would move the torso and nothing else, which is why it is
## NOT wired up despite having the second-largest clip count. Quaternius UAL2 and
## the CMU set both fill the body; UAL2 additionally drives every finger.
##
## THE PLAYBACK MODEL
##
## A clip is authored against ITS OWN skeleton, and its bone names are resolved to
## standard slots through `Humanoid.resolve`. The clip's per-frame rotation DELTA
## is then applied to the target rig's bone in that bone's own local space. Deltas,
## not absolute poses, because the two rest poses disagree: a library arm points
## down its own local -Z and a photogrammetry scan's points elsewhere, so copying an
## absolute rotation folds the character.
##
## Verified by probe_retarget_play.gd: `LightWalking` on the hopper rig drives
## 19/56 bones with real excursions (RightFoot 84°, RightUpperLeg 69°,
## LeftUpperLeg 56°); `idle` on a 41-year-old's breathing pose moves 17/52. A
## retarget that "succeeded" but moved nothing is the failure mode this measures
## against.
##
## Player.advance() is not used. Under a headless run the mixer retries the
## library's `%GeneralSkeleton:` unique-name paths forever and the process hangs;
## sampling the curves directly is deterministic and is what the probes do.

## Where the clips live. `res://` paths, so they ship with the game.
const LIB_DIR := "res://assets/anim/"

## Library file -> how many standard slots it actually drives, as measured. Kept
## beside the loader so a future library cannot be added without a score.
const SCORES := {
	"ual2": 53,
	"shooterl": 53,
	"melee": 56,
	"cmu": 22,
	"kaykit": 17,
}

## Standard slot -> [x, y, z] axis in that bone's LOCAL space whose rotation the
## clip drives. Not used to remap axes any more — deltas make that unnecessary —
## but kept for the callers that ask which axis a limb swings about.
const REST_EPS := 1.0e-4


## Load a library by short name.
##
## Two storage forms are supported, because the two biggest usable sources ship
## differently and neither conversion is free:
##
##   `assets/anim/<short>.glb`  — an imported character GLB whose AnimationPlayer
##                                carries the clips (Quaternius UAL1/UAL2, KayKit).
##                                Loading it instantiates a whole mannequin, so the
##                                clips are copied out and the node freed.
##   `assets/anim/<short>.res`  — a prebuilt AnimationLibrary (ShooterLib).
##
## Returns a NEW AnimationLibrary each call owning copies of the clips.
static func load_library(short: String) -> AnimationLibrary:
	# `.gltf` as well as `.glb`: the Quaternius UAL1 mirror ships as glTF+bin, and
	# checking only `.glb` here returned null for it while `load()` on the exact
	# same path worked — the whole library silently vanished from the project.
	for ext in [".glb", ".gltf"]:
		var p := LIB_DIR + short + String(ext)
		if ResourceLoader.exists(p):
			return _from_glb(p)
	var res := LIB_DIR + short + ".res"
	if ResourceLoader.exists(res):
		var lib = load(res)
		if lib is AnimationLibrary:
			return lib
	return null


static func _from_glb(path: String) -> AnimationLibrary:
	var ps = load(path)
	if ps == null:
		return null
	var inst: Node = (ps as PackedScene).instantiate()
	var ap := _find_player(inst)
	var out := AnimationLibrary.new()
	if ap != null:
		for lname in ap.get_animation_library_list():
			var src := ap.get_animation_library(lname)
			for n in src.get_animation_list():
				out.add_animation(String(n), src.get_animation(n))
	inst.free()
	return out


## Bone name -> that bone's REST local rotation in the library's own skeleton.
##
## Needed because a clip's keyframe is a bone-LOCAL rotation that REPLACES the
## library skeleton's rest rotation. Dropped straight onto a rig whose rest
## rotation is different — every rig in this project — the limb points the wrong
## way. The correct transfer is `target_rest_local * source_rest_local^-1 *
## clip_local`, and this function supplies the middle term.
static func source_rest(short: String) -> Dictionary:
	var out: Dictionary = {}
	var path := ""
	for ext in [".glb", ".gltf"]:
		var p := LIB_DIR + short + String(ext)
		if ResourceLoader.exists(p):
			path = p
			break
	if path == "":
		return out
	var ps = load(path)
	if ps == null or not (ps is PackedScene):
		return out
	var inst: Node = (ps as PackedScene).instantiate()
	var sk: Skeleton3D = _find_skel(inst)
	if sk != null:
		for i in sk.get_bone_count():
			out[String(sk.get_bone_name(i))] = sk.get_bone_rest(i).basis.get_rotation_quaternion()
	inst.free()
	return out


## The library skeleton's HIERARCHY, cached per short name: bone names, each
## bone's parent index (-1 at the root), and each bone's rest LOCAL rotation.
##
## The mocap layer needs the hierarchy, not just a name->rest map, because the
## only frame-independent way to move a clip onto another rig is to run forward
## kinematics on the LIBRARY's own skeleton first. Measured cost of not doing
## that: the same deviation applied per-bone in local space splayed the thighs
## wide and left the jaw below the neck, because these two rigs' rest axes differ
## by up to 180 degrees on the legs.
static var _plan_cache: Dictionary = {}


static func source_plan(short: String) -> Dictionary:
	if _plan_cache.has(short):
		return _plan_cache[short]
	var out: Dictionary = {"names": [], "parents": [], "rest_local": [], "by_name": {}}
	var path := ""
	for ext in [".glb", ".gltf"]:
		var p := LIB_DIR + short + String(ext)
		if ResourceLoader.exists(p):
			path = p
			break
	if path != "":
		var ps = load(path)
		if ps != null and ps is PackedScene:
			var inst: Node = (ps as PackedScene).instantiate()
			var sk := _find_skel(inst)
			if sk != null:
				var names: Array = []
				var by_name: Dictionary = {}
				for i in sk.get_bone_count():
					names.append(String(sk.get_bone_name(i)))
					by_name[String(sk.get_bone_name(i))] = i
				var parents: Array = []
				var rest_local: Array = []
				for i in sk.get_bone_count():
					parents.append(sk.get_bone_parent(i))
					rest_local.append(
						sk.get_bone_rest(i).basis.get_rotation_quaternion())
				out["names"] = names
				out["parents"] = parents
				out["rest_local"] = rest_local
				out["by_name"] = by_name
				# The library's REST WORLD origins, and the direction each source
				# bone points at rest (toward its first child). The retarget needs
				# both: a world-space deviation from the source cannot be applied to
				# a target whose rest axes differ without first rotating the source's
				# rest direction onto the target's. Measured without it, ual2's
				# T-posed arm (1.00, 0.00, -0.02) driven onto these A-posed scans
				# (0.71, -0.71, 0.00) — 45.0 degrees apart — swung both arms inward
				# until `hand_l` sat at relX -0.104, i.e. crossed past the midline.
				var src_o: Array = []
				var src_dir: Array = []
				for i in sk.get_bone_count():
					src_o.append(sk.get_bone_global_rest(i).origin)
				for i in sk.get_bone_count():
					var kid := -1
					for j in sk.get_bone_count():
						if sk.get_bone_parent(j) == i:
							kid = j
							break
					if kid >= 0:
						var d: Vector3 = (src_o[kid] as Vector3) - (src_o[i] as Vector3)
						src_dir.append(d.normalized() if d.length() > 1e-5 else Vector3.ZERO)
					else:
						src_dir.append(Vector3.ZERO)
				out["rest_origin"] = src_o
				out["rest_dir"] = src_dir
			inst.free()
	_plan_cache[short] = out
	return out


## Global rotations of the library's own skeleton at time `when`, by bone name.
##
## Forward kinematics down the library's hierarchy, with the clip's value where a
## track exists and the bone's rest where it does not. Bones left untracked
## therefore STILL MOVE — they inherit their parent — which is what keeps a jaw
## attached to a turning head and fingers attached to a swinging hand.
##
## Returns {} when the library has no model (the `.res` form), in which case the
## caller falls back to local-space deltas and accepts that limitation.
static func animated_globals(short: String, clip: Animation, when: float) -> Dictionary:
	var plan := source_plan(short)
	var names: Array = plan.get("names", [])
	if names.is_empty():
		return {}
	var parents: Array = plan["parents"]
	var rest_local: Array = plan["rest_local"]
	var by_name: Dictionary = plan["by_name"]

	# track index per bone, resolved once per call from the clip's paths
	var track_of: Dictionary = {}
	for t in clip.get_track_count():
		if clip.track_get_type(t) != Animation.TYPE_ROTATION_3D:
			continue
		var key := String(clip.track_get_path(t).get_concatenated_subnames())
		var bi: int = int(by_name.get(key, -1))
		if bi >= 0:
			track_of[bi] = t

	var glob: Array = []
	glob.resize(names.size())
	for i in names.size():
		var local: Quaternion = rest_local[i]
		if track_of.has(i):
			# The glTF value is the bone's absolute local rotation in the
			# library's frame, rest included — it replaces the rest outright.
			local = sample(clip, int(track_of[i]), when)
		var p := int(parents[i])
		if p >= 0 and p < glob.size():
			glob[i] = (glob[p] as Quaternion) * local
		else:
			glob[i] = local
	var out: Dictionary = {}
	for i in names.size():
		out[String(names[i])] = glob[i]
	return out


## Same, but at the library's REST pose. Used as the denominator of the
## world-space deviation `animated * rest^-1`.
static func rest_globals(short: String) -> Dictionary:
	var plan := source_plan(short)
	var names: Array = plan.get("names", [])
	var parents: Array = plan.get("parents", [])
	var rest_local: Array = plan.get("rest_local", [])
	var glob: Array = []
	glob.resize(names.size())
	for i in names.size():
		var p := int(parents[i])
		if p >= 0 and p < glob.size():
			glob[i] = (glob[p] as Quaternion) * (rest_local[i] as Quaternion)
		else:
			glob[i] = rest_local[i]
	var out: Dictionary = {}
	for i in names.size():
		out[String(names[i])] = glob[i]
	return out


static func _find_skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n as Skeleton3D
	for c in n.get_children():
		var r := _find_skel(c)
		if r != null:
			return r
	return null


static func _find_player(n: Node) -> AnimationPlayer:
	if n is AnimationPlayer:
		return n as AnimationPlayer
	for c in n.get_children():
		var r := _find_player(c)
		if r != null:
			return r
	return null


## When a clip name does not resolve, try these suffixes/appendix forms before
## giving up.
##
## Godot's glTF importer STRIPS a trailing `_Loop` from the animation name and
## turns it into the clip's loop flag. So the Quaternius file's
## `Walk_Carry_Loop` is stored as `Walk_Carry`, and every entry written against
## the upstream name failed to load — 29 of 40 mappings, measured. Rather than
## depend on the importer's naming rule, resolve through a candidate list, and
## keep the upstream spelling in the table so the source stays recognisable.
const LOOP_SUFFIXES := ["", "_Loop", "_loop", "Loop"]


## The key to look up, given a game action name. "" when the table has no entry.
static func clip_for(action: String) -> Array:
	return Array(CLIPS.get(action, []))


## Resolve `action` to [library, clip_name], or ["", ""] when it cannot.
static func resolve_clip(action: String) -> Array:
	var e := clip_for(action)
	if e.size() < 2:
		return ["", ""]
	var short := String(e[0])
	var want := String(e[1])
	var lib := load_library(short)
	if lib == null:
		return ["", ""]
	# The upstream spelling first, then the importer's stripped forms.
	var base := want
	for suf in LOOP_SUFFIXES:
		if suf != "" and want.ends_with(suf):
			base = want.substr(0, want.length() - suf.length())
			break
	for cand in [want, base, base + "_Loop", base + "_loop"]:
		if lib.has_animation(String(cand)):
			return [short, String(cand)]
	return ["", ""]


## Which library file provides each named game action, and which clip to play.
##
## Chosen by coverage, not by clip count: KayKit has 139 clips but its skeleton
## fills 17 of the 56 standard slots, so it would animate a torso and nothing
## else. UAL2 fills 53 and is CC0, which is why it carries the locomotion.
## `shooterl` is the only source with real weapon handling (180 clips: aim, fire,
## reload by weapon type, wall cover, downed states).
const CLIPS := {
	"walk": ["ual2", "Walk_Carry_Loop"],
	"idle": ["ual2", "Idle_No_Loop"],
	"idle_folded": ["ual2", "Idle_FoldArms_Loop"],
	"idle_phone": ["ual2", "Idle_TalkingPhone_Loop"],
	"idle_shield": ["ual2", "Idle_Shield_Loop"],
	# NOT Idle_TalkingPhone_Loop: that clip is a person on a phone call, hand
	# raised to the ear. Played as a conversation idle it reads as the character
	# chatting on a mobile while someone talks to their face — measured on Mike,
	# whose hand travelled 0.41 m against a 0.33 m arm.
	#
	# `Idle_No_Loop` is the same base stance the listener uses, so the hero and the
	# scene partner stand the same way and the mouth carries the conversation.
	"talk": ["ual2", "Idle_No_Loop"],
	"sit_talk": ["uallib", "Sitting_Talking_Loop"],
	"sit": ["uallib", "Sitting_Idle_Loop"],
	"zombie_idle": ["ual2", "Zombie_Idle_Loop"],
	"zombie_walk": ["ual2", "Zombie_Walk_Fwd_Loop"],
	"climb": ["ual2", "ClimbUp_1m"],
	"jump": ["uallib", "Jump_Start"],
	"land": ["ual2", "NinjaJump_Land"],
	"roll": ["uallib", "Roll"],
	"punch": ["uallib", "Punch_Jab"],
	"punch_cross": ["uallib", "Punch_Cross"],
	"pistol_aim": ["uallib", "Pistol_Aim_Neutral"],
	"pistol_fire": ["uallib", "Pistol_Shoot"],
	"pistol_reload": ["uallib", "Pistol_Reload"],
	"walk_formal": ["uallib", "Walk_Formal_Loop"],
	"jog": ["uallib", "Jog_Fwd_Loop"],
	"sprint": ["uallib", "Sprint_Loop"],
	"crouch": ["uallib", "Crouch_Idle_Loop"],
	"crouch_walk": ["uallib", "Crouch_Fwd_Loop"],
	"drive": ["uallib", "Driving_Loop"],
	"swim": ["uallib", "Swim_Fwd_Loop"],
	"hit": ["uallib", "Hit_Chest"],
	"death": ["uallib", "Death01"],
	"wave": ["uallib", "Dance_Loop"],
	"pickup": ["uallib", "PickUp_Table"],
	"push": ["uallib", "Push_Loop"],
	"aim_rifle": ["shooterl", "aim-rifle"],
	"shoot_rifle": ["shooterl", "shoot-rifle-light"],
	"reload_rifle": ["shooterl", "reload-rifle"],
	"aim_hip": ["shooterl", "aim-hip"],
	"throw": ["shooterl", "throw-grenade-"],
	"interact": ["shooterl", "interact-button"],
	"vault": ["shooterl", "vault-generic"],
	"ko_idle": ["shooterl", "ko-idle"],
	"getup": ["shooterl", "ko-getup"],
}

## The skeleton the imported GLB animation libraries were authored on:
## `AnimationLibrary_Godot_Standard.gltf` and `UAL2_Standard.glb` both use this
## node name in their track paths. Loading the GLB is only needed for the clips,
## but the node name is what the tracks address.
const SRC_NODE := "%GeneralSkeleton"


## Every clip name in a library, sorted.
static func clips(lib: AnimationLibrary) -> PackedStringArray:
	var out := lib.get_animation_list()
	var arr: Array = []
	for n in out:
		arr.append(String(n))
	arr.sort()
	return PackedStringArray(arr)


## Build the binding table for one clip against one rig.
##
## Returns { "tracks": [[source_track, target_bone, key], ...], "slots": [...],
## "unmapped": [...] }. `target_bone` is -1 for a track the rig has no slot for,
## which is normal and is not an error: a 22-slot library played on a 56-slot rig
## leaves 34 of the rig's own bones at rest.
static func bind(clip: Animation, skel: Skeleton3D, slots: Dictionary) -> Dictionary:
	var tracks: Array = []
	var mapped: Array = []
	var unmapped: Array = []
	var seen := {}
	for t in clip.get_track_count():
		if clip.track_get_type(t) != Animation.TYPE_ROTATION_3D:
			continue
		var key := String(clip.track_get_path(t).get_concatenated_subnames())
		if key == "":
			continue
		var slot := slot_of(key)
		var tb := -1
		if slot != "" and slots.has(slot):
			tb = skel.find_bone(String(slots[slot]))
		tracks.append([t, tb, key])
		if tb >= 0:
			if not seen.has(slot):
				seen[slot] = true
				mapped.append(slot)
		elif not unmapped.has(key):
			unmapped.append(key)
	return {"tracks": tracks, "slots": mapped, "unmapped": unmapped}


## The standard slot a clip bone name belongs to.
## A one-bone skeleton reuses the alias table exactly as written; caching it
## matters because `bind` calls this once per track per clip.
static var _slot_cache: Dictionary = {}


static func slot_of(bone: String) -> String:
	if _slot_cache.has(bone):
		return String(_slot_cache[bone])
	var sk := Skeleton3D.new()
	sk.add_bone(bone)
	var res := Humanoid.resolve(sk)
	sk.free()
	var slot := ""
	for k in res.keys():
		slot = String(k)
		break
	_slot_cache[bone] = slot
	return slot


## Sample one rotation track at `when` (seconds into the clip), slerping between
## the two keys that straddle it. Returns the identity when the track is empty.
static func sample(clip: Animation, track: int, when: float) -> Quaternion:
	var keys := clip.track_get_key_count(track)
	if keys == 0:
		return Quaternion.IDENTITY
	if keys == 1:
		return clip.track_get_key_value(track, 0)
	if when <= clip.track_get_key_time(track, 0):
		return clip.track_get_key_value(track, 0)
	var prev_t := clip.track_get_key_time(track, 0)
	var prev_v: Quaternion = clip.track_get_key_value(track, 0)
	for k in range(1, keys):
		var kt := clip.track_get_key_time(track, k)
		if kt >= when:
			var span := kt - prev_t
			if span <= REST_EPS:
				return clip.track_get_key_value(track, k)
			return prev_v.slerp(clip.track_get_key_value(track, k),
				clampf((when - prev_t) / span, 0.0, 1.0))
		prev_t = kt
		prev_v = clip.track_get_key_value(track, k)
	return prev_v


## Short-way-round angle of a quaternion, in degrees.
##
## `Quaternion.get_angle()` returns [0, 2π]. q and -q are the same rotation but
## report angles that sum to 2π, so a 0.1° wobble whose sign flipped reads as
## 359.9°. Measured on a real clip: a leg swing reported 359.9° before this fold
## and 68.8° after, on the same data.
static func short_deg(q: Quaternion) -> float:
	var qq := q
	if qq.w < 0.0:
		qq = Quaternion(-qq.x, -qq.y, -qq.z, -qq.w)
	return rad_to_deg(2.0 * acos(clampf(qq.w, -1.0, 1.0)))