class_name Player
extends CharacterBody3D
## Third-person player controller.
##
## Movement constants are the browser build's: eye 1.62 m, walk 5.2 m/s, run
## 10.5 m/s, gravity 24 m/s². The camera is a spring arm behind a shoulder at
## chest height, so a 1.45 m character and a 1.86 m character both frame
## correctly — the arm length scales with the rig height.

## 5.2 / 10.5 m/s was 18.7 / 37.8 km/h: the character walked faster than Usain
## Bolt sprints and the legs had to cycle 13-27 times a second to keep up, which
## is why they read as a blur. A 0.59 m leg cannot hold a stride at 10.5 m/s
## without the planted foot skating, so the speed now matches what the gait can
## actually deliver: a brisk walk and a real sprint.
const WALK := 2.4
const RUN := 5.2
const GRAV := 24.0
const JUMP := 6.4
const ACCEL := 26.0
const TURN := 12.0

## The scene the player's rig lives under. Assigned by main.
var rig: Node3D
var camera: Camera3D
var world: Node3D
var world_builder: WorldBuilder
## Set while driving; the controller then rides along instead of walking.
var in_vehicle: Vehicle
## Set by main while the full-screen map covers the view: the hero must not walk
## blind under an overlay the player cannot see through.
var input_blocked := false

var yaw := 0.0
var pitch := -0.12
var _vel_y := 0.0
var _speed := 0.0
var _step_dist := 0.0
var _zoom := 1.0

## Health the encounter system drains when a creature lands a hit. Regenerates
## slowly out of combat: there are no pickups in Hawkins and a dead end,
## so a wounded hero who breaks contact recovers instead of being stuck.
const HEALTH_MAX := 100.0
const HEALTH_REGEN_DELAY := 6.0
var health := HEALTH_MAX
var dead := false
var _regen_wait := 0.0
## Camera punch, in degrees, applied on top of the pitch for `hit_shake` seconds.
var _shake := 0.0
var _shake_amp := 0.0

@export var mouse_sensitivity := 0.0022
@export var arm_length := 2.45   # Natural GTA OTS distance
@export var arm_height := 1.48   # Upper body framing



func _ready() -> void:
	collision_layer = 0b0010          # player
	# World plus vehicles: without the vehicle bit the hero walked straight
	# through every parked car, because the cars sat on the same layer but
	# neither body masked it.
	collision_mask = 0b0101
	var shape := CapsuleShape3D.new()
	shape.radius = 0.36
	shape.height = 1.72
	var cs := CollisionShape3D.new()
	cs.shape = shape
	cs.position.y = 0.86
	add_child(cs)
	floor_snap_length = 0.4
	floor_max_angle = deg_to_rad(52)


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		yaw -= event.relative.x * mouse_sensitivity
		pitch = clampf(pitch - event.relative.y * mouse_sensitivity, -1.35, 1.05)
	elif event is InputEventMouseButton and event.pressed:
		if Input.mouse_mode != Input.MOUSE_MODE_CAPTURED:
			Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	elif event is InputEventKey and event.pressed and event.keycode == KEY_ESCAPE:
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE


func _physics_process(dt: float) -> void:
	if rig == null:
		return
	_tick_health(dt)
	_shake = maxf(0.0, _shake - dt)
	if dead:
		# Collapse rather than freeze standing: the rig falls with the body, the
		# camera keeps its orbit, and the encounter system respawns the hero.
		velocity.x = 0.0
		velocity.z = 0.0
		if not is_on_floor():
			_vel_y -= GRAV * dt
		else:
			_vel_y = -1.0
		velocity.y = _vel_y
		move_and_slide()
		if rig:
			rig.rotation.x = lerpf(rig.rotation.x, deg_to_rad(-78.0), Humanoid.ease_w(dt, 4.0))
		return
	if rig and rig.rotation.x != 0.0:
		rig.rotation.x = lerpf(rig.rotation.x, 0.0, Humanoid.ease_w(dt, 6.0))
	if in_vehicle:
		# Ride inside the cabin with the body disabled. With the hero's capsule
		# live and now colliding with cars (see collision_mask), sitting inside
		# the cabin body would push the car it is riding in.
		set_collision_layer_value(2, false)
		global_position = in_vehicle.global_position + Vector3(0, 0.55, 0)
		rig.global_position = global_position
		rig.rotation.y = in_vehicle.rotation.y
		return
	set_collision_layer_value(2, true)
	# Freeze movement while a cutscene owns the camera.
	var locked: bool = camera and camera.has_meta("locked") and bool(camera.get_meta("locked"))

	var input := Vector2.ZERO
	# Under the map the hero has no input at all: not walking and not jumping. The
	# jump branch used to test only `locked`, so with the overlay up the hero
	# hopped blind (measured 0.91 m peak, 32 airborne frames — exactly the
	# map-closed value). Nothing gets through here.
	if not locked and not input_blocked:
		# get_vector's third/fourth args are (negative_y, positive_y). Passing
		# move_forward as the negative action makes W return -1, and since fwd is
		# the direction the camera looks, every press of W walked the hero straight
		# at the lens. The order below makes forward = +1 so W walks away.
		input = Input.get_vector("move_left", "move_right", "move_back", "move_forward")

	var want_run := Input.is_action_pressed("sprint") and not locked and not input_blocked
	# Speed scales with the body: a 1.45 m child and a 1.86 m adult cannot cross
	# the same ground with the same cadence, and a short-legged rig forced to an
	# adult's pace has to step twice as often. Normalising to 1.80 m keeps the
	# gait looking the same on every hero.
	var scale := 1.0
	if rig:
		scale = clampf(float(rig.height) / 1.80, 0.72, 1.12)
	var target_speed := (RUN if want_run else WALK) * scale if input.length() > 0.05 else 0.0

	# Move relative to where the camera looks, flattened.
	var fwd := Vector3(-sin(yaw), 0, -cos(yaw))
	var right := Vector3(cos(yaw), 0, -sin(yaw))
	var wish := (fwd * input.y + right * input.x)
	if wish.length() > 1.0:
		wish = wish.normalized()

	var planar := Vector3(velocity.x, 0, velocity.z)
	if input_blocked:
		# Stop dead rather than decelerate: the lerp is gentle enough that opening
		# the map at a sprint still carried the hero 1.3 m out from under the
		# overlay. A menu is not a coasting brake. Velocity is cleared here rather
		# than skipped, or the old value would keep being applied by move_and_slide.
		planar = Vector3.ZERO
	else:
		planar = planar.lerp(wish * target_speed, clampf(dt * ACCEL * 0.16, 0.0, 1.0))
	velocity.x = planar.x
	velocity.z = planar.z
	_speed = planar.length()

	if not is_on_floor():
		_vel_y -= GRAV * dt
	elif not locked and not input_blocked and Input.is_action_just_pressed("jump"):
		_vel_y = JUMP
	else:
		_vel_y = -1.0
	velocity.y = _vel_y
	move_and_slide()

	# Footstep audio
	if is_on_floor() and _speed > 0.4:
		_step_dist += _speed * dt
		var stride := 1.30 if want_run else 0.88
		if _step_dist >= stride:
			_step_dist = 0.0
			if SoundManager.instance:
				var on_grass := world_builder != null and world_builder.is_grass_at(global_position)
				SoundManager.instance.play_footstep(not on_grass)
	else:
		_step_dist = 0.0

	# Face the direction of travel, not the camera, so strafing reads as strafing.
	# During a scene the director owns the facing instead: it has turned the hero
	# toward their scene partner, and re-facing them to the camera yaw would spin
	# them back around mid-conversation.
	var face_angle := yaw + PI
	if planar.length() > 0.4:
		# Every rig's face is local +Z (chin and toes both sit at +Z in rest
		# pose), so the yaw that points it along travel is atan2(x, z). The old
		# atan2(-x, -z) aimed local +Z exactly opposite the motion and every
		# hero moonwalked with his back to the camera.
		face_angle = atan2(planar.x, planar.z)
	if not locked:
		rig.rotation.y = lerp_angle(rig.rotation.y, face_angle, clampf(dt * TURN, 0.0, 1.0))

	# Put the rig where the body is.
	rig.global_position = global_position

	# Check water immersion for mud/sweat washing
	if rig and world:
		# Ground water cells or rivers at y <= 0.20 m
		var in_puddle: bool = global_position.y < 0.25
		rig.set("in_water", in_puddle)


func animate_rig(dt: float, speaking := false, gesture := "") -> void:
	if rig == null:
		return
	rig.animate(dt, _speed, speaking, gesture)


## Take a hit from an enemy. Writes a camera punch and a short invulnerable
## window so a charging creature cannot delete the whole bar in one contact.
func take_damage(amount: float, from: Vector3) -> void:
	if dead:
		return
	health = maxf(0.0, health - amount)
	_regen_wait = HEALTH_REGEN_DELAY
	_shake = 0.36
	_shake_amp = clampf(amount * 0.28, 1.2, 5.0)
	# Knockback along the hit direction, so contact has weight.
	var push := global_position - from
	push.y = 0.0
	if push.length() > 0.01:
		velocity += push.normalized() * clampf(amount * 0.20, 1.4, 5.0)
	if health <= 0.0:
		dead = true


func heal_full() -> void:
	health = HEALTH_MAX
	dead = false


func _tick_health(dt: float) -> void:
	if dead:
		return
	if _regen_wait > 0.0:
		_regen_wait -= dt
	elif health < HEALTH_MAX:
		health = minf(HEALTH_MAX, health + dt * 3.2)


func current_speed() -> float:
	return _speed


## Where the follow camera wants to be, given the current yaw/pitch/body.
## Returns [position, look_target]. Split out so the director can hand the lens
## over to exactly this framing on the frame a scene ends, instead of releasing
## the lock and letting the lerp swing the whole world round.
func camera_target() -> Array:
	var h := 1.70 if rig == null else float(rig.height)
	var dist := arm_length * (h / 1.80)
	var height := arm_height * (h / 1.80)
	if in_vehicle:
		# Pull back and up for driving; the car is 4.25 m long, so the walking
		# arm would sit inside the cabin.
		dist = 7.6
		height = 2.35
	var head := global_position + Vector3(0, height, 0)
	# over-the-shoulder: a little to the right of the axis
	var right := Vector3(cos(yaw), 0, -sin(yaw))
	var back := Vector3(sin(yaw), 0, cos(yaw))
	var want := head + back * dist + right * 0.42 + Vector3(0, sin(-pitch) * dist * 0.55, 0)
	want.y = maxf(want.y, 0.55)
	var space := get_world_3d().direct_space_state
	var to := want
	if space:
		var q := PhysicsRayQueryParameters3D.create(head, want, 0b0001)
		q.exclude = [get_rid()]
		var hit := space.intersect_ray(q)
		if hit:
			# Stop SHORT of the wall — never past it. The old code added 0.35 m
			# along the ray, but the hero's capsule already keeps the wall at least
			# 0.36 m away, so the arm collapsed to ~0.01 m, the lens ended up on
			# his own head and the model filled the screen from the inside.
			# Measured over every building face at 0.36-1.5 m stand-off, the head
			# was behind the lens on 25% of sampled headings.
			var hp: Vector3 = hit["position"]
			var dir := (want - head).normalized()
			var room: float = head.distance_to(hp) - 0.30
			# Minimum stand-off so the hero is always in front of the lens. When
			# the wall is closer than that, climb instead of jamming the camera
			# against him: looking down over the obstacle reads; a 2 cm arm does
			# not.
			var floor_arm := 0.85
			if room >= floor_arm:
				to = head + dir * room
			else:
				var climbed := false
				for lift in [0.6, 1.0, 1.4, 1.9, 2.5]:
					var cand := head + dir * 0.9 + Vector3(0, float(lift), 0)
					var q2 := PhysicsRayQueryParameters3D.create(head, cand, 0b0001)
					q2.exclude = [get_rid()]
					if space.intersect_ray(q2).is_empty():
						to = cand
						climbed = true
						break
				if not climbed:
					to = head + dir * floor_arm
	# Never let the lens drop below the hero's knees: the old floor of y=0.55 was
	# applied before the wall march, so a pulled-in arm could still end up under
	# the street.
	to.y = maxf(to.y, global_position.y + 0.35)
	# Look slightly past the head along the arm's own axis, scaled by the arm
	# that was actually achieved. The old constant `back * 1.2` sat BEHIND the
	# lens whenever the arm was shorter than 1.2 m (any wall behind the hero), and
	# look_at then swung the camera 170 degrees away from him. Scaling the offset
	# to the arm keeps the head in frame at every stand-off.
	var arm_now: float = to.distance_to(head)
	var look := head + Vector3(0, 0.05, 0) + back * minf(1.2, maxf(0.18, arm_now * 0.32))
	return [to, look]


## Drop the lens on the follow framing immediately, no easing. Used when a scene
## ends so the first gameplay frame is continuous with the last cutscene frame.
func snap_camera() -> void:
	if camera == null:
		return
	var t := camera_target()
	camera.global_position = t[0]
	_aim_camera(t[1])
	# The fill lamp belongs on this camera's side of the hero. Back in gameplay
	# the follow camera is always behind the hero, so this restores the rule the
	# lamp was designed around; the cutscene steers it per shot instead.
	if rig:
		rig.call("place_fill_light", camera.global_position)


## Place the orbit camera behind the player's shoulder.
func update_camera(dt: float) -> void:
	if camera == null:
		return
	if camera.has_meta("locked") and bool(camera.get_meta("locked")):
		return
	var t := camera_target()
	var to: Vector3 = t[0]
	# A cutscene or a car exit can hand the camera back from metres away: ease out
	# of the gap exponentially so a large gap closes fast and a small one glides.
	# The old dt*45 clamp saturated at 1.0 below 45 fps — on the 19-28 fps target
	# hardware every long swing was a hard cut.
	var gap: float = camera.global_position.distance_to(to)
	var rate := 14.0 if gap < 3.5 else 45.0
	var a: float = 1.0 - exp(-rate * dt)
	camera.global_position = camera.global_position.lerp(to, clampf(a, 0.0, 1.0))
	# Re-derive the look from where the lens ACTUALLY ended up, so the head stays
	# framed mid-glide rather than snapping the aim ahead of the position.
	var look: Vector3 = t[1]
	_aim_camera(look)
	# Keep the hero's fill on the camera's side while the follow lens glides; a
	# lamp left behind on a cutscene bearing lightens the street instead of the
	# character it exists for.
	if rig:
		rig.call("place_fill_light", camera.global_position)


## Unit direction the lens is looking along, flattened nowhere. Used by the
## weapon system to aim, so the bullet goes exactly where the crosshair is.
func aim_direction() -> Vector3:
	var p := pitch
	if _shake > 0.0:
		p += sin(_shake * 74.0) * _shake_amp * 0.004
	return Vector3(-sin(yaw) * cos(p), sin(p), -cos(yaw) * cos(p)).normalized()


func _aim_camera(look: Vector3) -> void:
	# Camera punch: a decaying high-frequency rotation on the aim point, so a
	# creature's swipe and the hero's own gunshot both register in the frame.
	if _shake > 0.0:
		var k: float = _shake_amp * 0.010 * (_shake / 0.36)
		look += Vector3(sin(_shake * 61.0) * k, cos(_shake * 47.0) * k, 0.0)
	var head := global_position + Vector3(0, 1.7 if rig == null else float(rig.height), 0)
	var back := Vector3(sin(yaw), 0, cos(yaw))
	# Guard the degenerate case: if the camera ends up directly above or below
	# its look target, look_at() has no up vector to work with and Godot warns
	# (and picks an arbitrary roll for one frame).
	var to_look := look - camera.global_position
	if to_look.length() < 0.001:
		return
	if absf(to_look.normalized().dot(Vector3.UP)) > 0.9995:
		look += back * 0.25
		to_look = look - camera.global_position
	camera.look_at(look, Vector3.UP)
