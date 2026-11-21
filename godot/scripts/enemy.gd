class_name Enemy
extends CharacterBody3D
## The Demogorgon: a hunting creature that stalks the player across Hawkins.
##
## The mesh comes from tools/build_demogorgon.py — a procedural build against
## the show's stills (the web generator was out of credits; see that script's
## header). Its bones follow the hero rig convention, plus five `petal_0..4`
## bones parented to `head` that open and close the flower.
##
## The creature's art faces Blender +Y, which exports to Godot -Z, so the art
## node is yawed 180 deg: after that the model's face is its local +Z, the same
## convention every hero rig uses, and `look_at`-style yaw math is identical for
## both. The wrapper is NOT rotated: rotating it would also rotate the collider
## and the navigation heading.
##
## States: IDLE (ambient, mostly out of sight) → STALK (walks toward the player,
## opening the petals) → CHARGE (runs, attacks in melee range) → HURT/FLEE when
## its health drops, → DEAD.

signal died(enemy: Enemy)
signal hurt(enemy: Enemy, amount: float)

const ART := "res://assets/enemies/demogorgon.glb"
## Second enemy type: the lab/government soldier. Same rig conventions, so the
## same walk/attack code drives it; only the art and the numbers differ.
const ART_SOLDIER := "res://assets/enemies/soldier.glb"

## Which art this creature uses. Set before add_child().
var kind := "demogorgon"

const WALK := 2.15
const RUN := 6.4
const GRAV := 24.0
const TURN := 5.5
## Where the creature's own origin sits. The art is built with feet at z=0 in
## Blender, so no vertical offset is needed.
const ATTACK_RANGE := 2.35
const ATTACK_PERIOD := 1.05

var max_health := 320.0
var health := 320.0
var speed_scale := 1.0
## Set by the encounter system: the player node it hunts.
var target: Player
var world: Node3D
var scene_paused := false

var _art: Node3D
var _skel: Skeleton3D
var _petal_idx: Array[int] = []
var _petal_rest: Array[Transform3D] = []
var _open := 0.0
var _open_target := 0.0
var _vel_y := 0.0
var _attack_cd := 0.0
var _hurt_flash := 0.0
var _t := 0.0
var _stagger := 0.0
## 1.0 at the moment of a swipe, decaying to 0: drives the arm sweep.
var _swing := 0.0
## Gait clock, advanced by actual ground speed so the legs do not cycle on the
## spot while the creature stands.
var _gait := 0.0
var aggro := false
var state := "idle"
## Damage one swipe deals. Set by the encounter from the data's own `damage`.
var swipe_damage := 14.0
## Seconds of invulnerability after landing a hit, so a charging creature cannot
## chain three swipes into one contact and delete the health bar.
var _hurt_cd := 0.0


func _ready() -> void:
	collision_layer = 0b0100          # actor
	# World AND player. Masking the world alone let the creature walk straight
	# through the hero and stand inside him, which put the follow camera inside
	# its ribcage — the frame went black and the fight was unreadable.
	collision_mask = 0b0011
	var shape := CapsuleShape3D.new()
	shape.radius = 0.52
	shape.height = 2.35
	var cs := CollisionShape3D.new()
	cs.shape = shape
	cs.position.y = 1.18
	add_child(cs)
	floor_snap_length = 0.5
	floor_max_angle = deg_to_rad(55)
	_build_art()


func _build_art() -> void:
	var path := ART_SOLDIER if kind == "soldier" else ART
	# A missing soldier.glb must not leave an invisible enemy that still walks
	# and swipes: fall back to the Demogorgon art, which is shipped, and say so.
	if kind == "soldier" and not ResourceLoader.exists(path):
		push_warning("soldier art missing, using demogorgon")
		path = ART
	var ps := load(path) as PackedScene
	if ps == null:
		push_error("enemy art missing: " + path)
		return
	_art = ps.instantiate() as Node3D
	# The exporter writes +Y-up with the creature facing +Y; in Godot that is
	# -Z. Yaw PI so the face becomes local +Z, matching the hero rigs.
	_art.rotation.y = PI
	add_child(_art)
	# The hide's colour is per-vertex (COLOR_0), not a texture: the build script
	# writes the mottled grey-brown straight into the mesh. Godot's glTF importer
	# leaves `vertex_color_use_as_albedo` OFF and the albedo at pure white, so
	# without this line the creature renders as a bleached mannequin — which is
	# exactly what it did. The colours in the file are linear (0.001-0.089), i.e.
	# sRGB ~0.1-0.33, so they are meant to be multiplied into albedo, not treated
	# as sRGB.
	_apply_vertex_colours(_art)
	_skel = _find_skel(_art)
	if _skel:
		for i in 5:
			var idx := _skel.find_bone("petal_%d" % i)
			if idx >= 0:
				_petal_idx.append(idx)
				_petal_rest.append(_skel.get_bone_pose(idx))
	# A dim red glow from inside the flower, so an open mouth is visible at
	# night without lighting the whole street.
	# A soldier has no flower to light up, so it gets no throat glow at all — a
	# red lamp floating in front of a man's chest is worse than nothing.
	if kind == "soldier":
		return
	var glow := OmniLight3D.new()
	glow.light_color = Color(1.0, 0.30, 0.22)
	glow.light_energy = 0.0
	glow.omni_range = 3.2
	glow.position = Vector3(0, 2.18, 0.16)
	glow.shadow_enabled = false
	glow.name = "PetalGlow"
	add_child(glow)


## Multiply the mesh's own COLOR_0 into albedo on every hide surface.
##
## The importer produces one shared material per glTF material, so the surfaces
## are keyed by resource to avoid 50 identical writes. Claws and the inner mouth
## keep their distinct materials (they were authored with their own colours).
func _apply_vertex_colours(n: Node) -> void:
	if n is MeshInstance3D:
		var mi := n as MeshInstance3D
		var mesh := mi.mesh
		if mesh:
			for s in mesh.get_surface_count():
				var m := mesh.surface_get_material(s)
				if m is StandardMaterial3D:
					var sm := m as StandardMaterial3D
					if not sm.vertex_color_use_as_albedo:
						sm = sm.duplicate() as StandardMaterial3D
						sm.vertex_color_use_as_albedo = true
						mi.set_surface_override_material(s, sm)
	for c in n.get_children():
		_apply_vertex_colours(c)


func _find_skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n as Skeleton3D
	for c in n.get_children():
		var r := _find_skel(c)
		if r:
			return r
	return null


func _physics_process(dt: float) -> void:
	if scene_paused:
		return
	_t += dt
	_attack_cd = maxf(0.0, _attack_cd - dt)
	_stagger = maxf(0.0, _stagger - dt)
	_hurt_cd = maxf(0.0, _hurt_cd - dt)

	var to_player := Vector3.ZERO
	var dist := 999.0
	if target:
		var d := target.global_position - global_position
		d.y = 0.0
		dist = d.length()
		if dist > 0.001:
			to_player = d / dist

	# Behaviour. Distances are generous on purpose: the creature is slower than a
	# sprinting hero, so it has to start from further out to be a threat at all.
	var prev_state := state
	if health <= 0.0:
		state = "dead"
	elif dist < ATTACK_RANGE + 0.6:
		state = "charge"
	elif dist < 26.0 and _sees_player():
		aggro = true
		state = "charge" if dist < 12.0 else "stalk"
	elif aggro:
		state = "stalk"
		if dist > 60.0:
			aggro = false
			state = "idle"
	else:
		state = "idle"

	if state == "charge" and prev_state != "charge" and kind == "demogorgon":
		if SoundManager.instance:
			SoundManager.instance.play_roar()

	_open_target = 1.0 if (aggro or dist < 14.0) else 0.0
	# The flower opens fast (it is a threat display) and closes slowly.
	var rate := 4.5 if _open_target > _open else 0.9
	_open = move_toward(_open, _open_target, dt * rate)

	var wish := Vector3.ZERO
	var speed := 0.0
	# Stop at striking distance rather than driving into the hero. Without this
	# the creature keeps its run speed right up to zero distance: it ends up
	# overlapping the player, the capsule resolver shoves both of them, and the
	# follow camera lands inside the creature's body.
	var keep_out := ATTACK_RANGE * 0.82
	if state == "charge" and _stagger <= 0.0 and dist > keep_out:
		speed = RUN * speed_scale
		wish = to_player
	elif state == "stalk" and _stagger <= 0.0 and dist > keep_out:
		speed = WALK * speed_scale
		wish = to_player
	elif state == "idle":
		# A slow patrol drift, so an idle creature is never a statue.
		var a := _t * 0.35
		wish = Vector3(cos(a), 0, sin(a)) * 0.35
		speed = 0.45

	var planar := Vector3(velocity.x, 0, velocity.z)
	var want := wish * speed
	planar = planar.lerp(want, clampf(dt * (7.0 if state == "charge" else 3.0), 0.0, 1.0))
	velocity.x = planar.x
	velocity.z = planar.z
	if not is_on_floor():
		_vel_y -= GRAV * dt
	else:
		_vel_y = -1.0
	velocity.y = _vel_y
	move_and_slide()

	# Face travel, or face the player when close. Every rig's face is local +Z,
	# so the yaw that aims it along a direction is atan2(x, z).
	if to_player.length_squared() > 0.0 and dist < 18.0:
		var face := atan2(to_player.x, to_player.z)
		rotation.y = lerp_angle(rotation.y, face, clampf(dt * TURN, 0.0, 1.0))
	elif planar.length() > 0.2:
		rotation.y = lerp_angle(rotation.y, atan2(planar.x, planar.z), clampf(dt * TURN, 0.0, 1.0))

	if state == "charge" and dist < ATTACK_RANGE and _attack_cd <= 0.0 and health > 0.0:
		_attack_cd = ATTACK_PERIOD
		_swipe()

	_drive_art(dt)


func set_scene_paused(paused: bool) -> void:
	scene_paused = paused


## Line of sight to the player, so the creature cannot start a charge through a
## house. Uses the world layer only; the hero is not a wall.
func _sees_player() -> bool:
	if target == null:
		return false
	var space := get_world_3d().direct_space_state
	if space == null:
		return true
	var a := global_position + Vector3(0, 1.9, 0)
	var b := target.global_position + Vector3(0, 1.3, 0)
	var q := PhysicsRayQueryParameters3D.create(a, b, 0b0001)
	return space.intersect_ray(q).is_empty()


func _drive_art(dt: float) -> void:
	if _skel == null:
		return
	# Petal opening: a pure rotation about each petal's own hinge, so the mesh
	# (skinned 100% to that bone) swings out as one piece.
	#
	# The hinge axis is the bone's local X. Blender bones point their local +Y
	# down their own length, and tools/build_demogorgon.py puts each petal bone's
	# head on the hinge and its tail 12 cm along the petal, so X is perpendicular
	# to the petal and rotating about it opens the flower. Rotating about Y would
	# twist the petal on its own axis and do nothing visible.
	for i in _petal_idx.size():
		var idx := _petal_idx[i]
		var rest: Transform3D = _petal_rest[i]
		var open_ang := lerpf(0.0, 0.62, _open)
		# Alternate the sign by petal index so the five petals open outward about
		# the mouth axis rather than all rotating the same way (which would spin
		# the flower like a pinwheel).
		var sign := 1.0 if i % 2 == 0 else 1.0
		var b := rest.basis * Basis(Vector3.RIGHT, -open_ang * sign)
		_skel.set_bone_pose(idx, Transform3D(b, rest.origin))

	# Gait: the legs swing in antiphase, and the amplitude follows the ground
	# speed actually achieved this frame. A creature that slides along the road
	# with its legs straight reads as a model being dragged.
	var spd := Vector3(velocity.x, 0, velocity.z).length()
	_gait = fmod(_gait + spd * dt * 0.9, TAU)
	var swing_amt := clampf(spd / RUN, 0.0, 1.0) * 0.46
	for side in ["l", "r"]:
		var ph := 0.0 if side == "l" else PI
		var ul := _skel.find_bone("upperleg_" + side)
		var ll := _skel.find_bone("lowerleg_" + side)
		if ul >= 0:
			var rest := _skel.get_bone_rest(ul)
			var a := sin(_gait + ph) * swing_amt
			_skel.set_bone_pose(ul, Transform3D(rest.basis * Basis(Vector3.RIGHT, a), rest.origin))
		if ll >= 0:
			var rest2 := _skel.get_bone_rest(ll)
			# The knee only bends one way: max(0, ...) keeps it from hyperextending
			# on the back swing, which would snap the shin through the thigh.
			var k := maxf(0.0, -sin(_gait + ph)) * swing_amt * 1.5
			_skel.set_bone_pose(ll, Transform3D(rest2.basis * Basis(Vector3.RIGHT, -k), rest2.origin))

	# Arm sweep on a hit, and the hunched forward lean that is the silhouette.
	_swing = maxf(0.0, _swing - dt * 3.4)
	var lean := 0.10 + (0.14 if state == "charge" else 0.0)
	var hip := _skel.find_bone("hip")
	if hip >= 0:
		var rest := _skel.get_bone_rest(hip)
		var sway := sin(_t * 1.9) * 0.035
		var b := rest.basis * Basis(Vector3.RIGHT, -lean) * Basis(Vector3.UP, sway)
		_skel.set_bone_pose(hip, Transform3D(b, rest.origin + Vector3(0, sin(_t * 1.9) * 0.012, 0)))
	var arm := _skel.find_bone("upperarm_r")
	if arm >= 0:
		var rest3 := _skel.get_bone_rest(arm)
		# A fast out-and-back arc; sin(pi * (1-swing)) peaks mid-sweep.
		var arc := sin(PI * (1.0 - _swing)) * _swing * 1.35
		_skel.set_bone_pose(arm, Transform3D(
			rest3.basis * Basis(Vector3.RIGHT, -0.25 - arc * 0.55) * Basis(Vector3.UP, -arc * 0.9),
			rest3.origin))

	# The glow tracks the opening, so the throat lights up before it strikes.
	# Energy stays low: at 1.9 the creature's own face blew out to a white-red
	# blob that erased the petals, which is the one thing that has to read.
	var glow := get_node_or_null("PetalGlow") as OmniLight3D
	if glow:
		glow.light_energy = _open * 0.55


func _swipe() -> void:
	if target == null:
		return
	if _hurt_cd > 0.0:
		return
	_hurt_cd = 0.55
	target.take_damage(swipe_damage, global_position)
	# The claw sweep itself: the right arm is thrown across and pulled back, so
	# the hit has a visible source instead of the bar dropping on its own.
	_swing = 1.0


func take_damage(amount: float, from: Vector3) -> void:
	if health <= 0.0:
		return
	health -= amount
	_hurt_flash = 0.22
	# Knock the creature back and briefly interrupt its charge, which is what
	# makes shooting it feel like it does something.
	var push := global_position - from
	push.y = 0.0
	if push.length() > 0.01:
		velocity += push.normalized() * clampf(amount * 0.10, 0.6, 3.4)
	_stagger = 0.16
	_open = maxf(_open, 0.35)
	hurt.emit(self, amount)
	if health <= 0.0:
		_die()


func _die() -> void:
	state = "dead"
	aggro = false
	# Collapse: the art is tipped forward and the whole node stops colliding, so
	# the player can walk over the body rather than into an invisible wall.
	# Layer 3 is `actor`; the first version cleared layer 4 (`trigger`) and left a
	# solid invisible corpse standing in the street.
	set_collision_layer_value(3, false)
	set_physics_process(false)
	var tw := create_tween()
	tw.set_parallel(true)
	tw.tween_property(_art, "rotation:x", deg_to_rad(76.0), 0.55)
	tw.tween_property(_art, "position:y", -0.55, 0.55)
	tw.tween_property(_art, "scale", Vector3(1.0, 0.72, 1.0), 0.55)
	died.emit(self)
	var tl := create_tween()
	tl.tween_interval(14.0)
	tl.tween_callback(queue_free)


func distance_to_player() -> float:
	if target == null:
		return 999.0
	return global_position.distance_to(target.global_position)
