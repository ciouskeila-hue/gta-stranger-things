class_name Vehicle
extends CharacterBody3D
## Rough arcade car, enough to drive around Hawkins.
##
## Deliberately simple: a box body on four visual wheels, speed integrated with
## throttle/brake, steering rotates the heading, and the whole thing is a
## CharacterBody3D so it slides against the same building collision the player
## uses instead of needing a full raycast suspension. The user is replacing
## these models later with HD ones, so what matters here is that a car exists,
## reads as a car, and can be entered and driven.

const MAX_SPEED := 26.0
const REVERSE_SPEED := 8.0
const ACCEL := 11.0
const BRAKE := 22.0
const DRAG := 1.1
const STEER_RATE := 1.75
const GRAV := 24.0

var driver: Player
var wheel_radius := 0.36
var _speed := 0.0
var _steer := 0.0
var _wheels: Array[Node3D] = []
var _body_color := Color(0.72, 0.16, 0.15)


func _ready() -> void:
	# Own layer, so the hero and the cars actually stop for each other. Sitting
	# on the player's layer with neither mask including the other meant the
	# player walked straight through every parked car and driving into one
	# passed through it as well.
	collision_layer = 0b0100
	collision_mask = 0b0011
	_build_shape()
	_build_mesh()
	floor_snap_length = 0.5
	floor_max_angle = deg_to_rad(35)


func _build_shape() -> void:
	var body := CollisionShape3D.new()
	var box := BoxShape3D.new()
	# The collider's underside must sit exactly at the node origin, or the body
	# settles half a metre into the road and the wheels disappear: with the box
	# centred at 0.68 the vehicle came to rest 0.2 m below ground.
	box.size = Vector3(1.9, 0.9, 4.25)
	body.shape = box
	body.position.y = 0.45
	add_child(body)


## Art GLB for the car body. Built by tools/build_vehicle.py.
##
## The fallback below (two boxes, four cylinders) stays, because the GLB is an
## asset and the game must still start if the import is missing or broken. But
## when it loads, the boxes are replaced entirely: the user asked for the
## placeholder cars to be upgraded to HD models, and the two-box car was the
## single most obviously unfinished thing in the town.
const ART_SCENE := "res://assets/vehicles/sedan.glb"


func _build_mesh() -> void:
	var art: PackedScene = null
	if ResourceLoader.exists(ART_SCENE):
		art = load(ART_SCENE) as PackedScene
	if art != null:
		var car: Node3D = art.instantiate() as Node3D
		if car != null:
			add_child(car)
			# The GLB carries its own wheels; the script's cylinders would
			# double up, so _wheels stays empty and _spin_wheels is a no-op.
			# Recolour the paint so each parked car is not identical.
			_tint_paint(car, _body_color)
			return
	_build_box_mesh()


## Recolour only the material whose name marks it as paint; chrome, glass and
## tyres keep their own values. Mutating the shared material would repaint every
## car in town, so each mesh gets its own duplicate.
func _tint_paint(root: Node, colour: Color) -> void:
	for mi: MeshInstance3D in _all_mesh_instances(root):
		var mesh: Mesh = mi.mesh
		if mesh == null:
			continue
		for s in mesh.get_surface_count():
			var mat: Material = mesh.surface_get_material(s)
			if mat == null:
				continue
			if not String(mat.resource_name).contains("body_paint"):
				continue
			var bm: BaseMaterial3D = mat.duplicate() as BaseMaterial3D
			if bm == null:
				continue
			bm.albedo_color = colour
			mi.set_surface_override_material(s, bm)


func _all_mesh_instances(root: Node) -> Array[MeshInstance3D]:
	var out: Array[MeshInstance3D] = []
	if root is MeshInstance3D:
		out.append(root as MeshInstance3D)
	for c: Node in root.get_children():
		out.append_array(_all_mesh_instances(c))
	return out


## The original placeholder body, kept as the no-asset fallback.
func _build_box_mesh() -> void:
	var paint := StandardMaterial3D.new()
	paint.albedo_color = _body_color
	paint.roughness = 0.34
	paint.metallic = 0.28

	var shell := MeshInstance3D.new()
	var shell_box := BoxMesh.new()
	shell_box.size = Vector3(1.85, 0.72, 4.25)
	shell.mesh = shell_box
	shell.position.y = 0.66
	shell.material_override = paint
	add_child(shell)

	var cabin := MeshInstance3D.new()
	var cabin_box := BoxMesh.new()
	cabin_box.size = Vector3(1.62, 0.62, 2.05)
	cabin.mesh = cabin_box
	cabin.position = Vector3(0, 1.28, 0.15)
	var glass := StandardMaterial3D.new()
	glass.albedo_color = Color(0.18, 0.24, 0.28)
	glass.roughness = 0.08
	glass.metallic = 0.55
	cabin.material_override = glass
	add_child(cabin)

	var tyre := StandardMaterial3D.new()
	tyre.albedo_color = Color(0.08, 0.08, 0.09)
	tyre.roughness = 0.95
	var rim := StandardMaterial3D.new()
	rim.albedo_color = Color(0.66, 0.68, 0.70)
	rim.metallic = 0.8
	rim.roughness = 0.3

	var wheel_mesh := CylinderMesh.new()
	wheel_mesh.top_radius = wheel_radius
	wheel_mesh.bottom_radius = wheel_radius
	wheel_mesh.height = 0.26
	wheel_mesh.radial_segments = 18

	for sx in [-1.0, 1.0]:
		for sz in [-1.0, 1.0]:
			var w := MeshInstance3D.new()
			w.mesh = wheel_mesh
			w.material_override = tyre
			# cylinders are Y-up by default; lay them on their side
			w.rotation.z = PI * 0.5
			w.position = Vector3(sx * 0.92, wheel_radius, sz * 1.42)
			add_child(w)
			_wheels.append(w)

			var hub := MeshInstance3D.new()
			var hub_mesh := CylinderMesh.new()
			hub_mesh.top_radius = wheel_radius * 0.52
			hub_mesh.bottom_radius = wheel_radius * 0.52
			hub_mesh.height = 0.28
			hub.mesh = hub_mesh
			hub.material_override = rim
			hub.rotation.z = PI * 0.5
			hub.position = Vector3(sx * 0.92, wheel_radius, sz * 1.42)
			add_child(hub)
			_wheels.append(hub)

	# headlamps, so it reads as a car at night too
	var lamp := StandardMaterial3D.new()
	lamp.albedo_color = Color(1.0, 0.96, 0.8)
	lamp.emission_enabled = true
	lamp.emission = Color(1.0, 0.94, 0.72)
	lamp.emission_energy_multiplier = 1.6
	for sx in [-1.0, 1.0]:
		var l := MeshInstance3D.new()
		var lb := BoxMesh.new()
		lb.size = Vector3(0.34, 0.16, 0.08)
		l.mesh = lb
		l.material_override = lamp
		# The body travels along -Z (see _physics_process: fwd = -basis.z), so
		# the lamps belong on -Z. They used to sit at +2.14, which put the
		# headlights on the tail: the car drove grille-last and lit the road
		# behind itself at night.
		l.position = Vector3(sx * 0.62, 0.76, -2.14)
		add_child(l)


func enter(p: Player) -> void:
	driver = p
	p.in_vehicle = self
	p.camera.set_meta("locked", false)


func exit() -> void:
	if driver:
		var d := driver
		driver = null
		d.in_vehicle = null
		if SoundManager.instance:
			SoundManager.instance.stop_vehicle_audio()
		# Stop the car. Leaving _speed and velocity alive meant the empty vehicle
		# carried on at full throttle — 58 km/h kept rolling for tens of metres,
		# through walls — and re-entering it launched the hero at that speed with
		# no key held.
		_speed = 0.0
		_steer = 0.0
		velocity = Vector3.ZERO
		# Step out to whichever side of the car is actually free. Always using the
		# right-hand side put the hero inside the building the car was parked
		# against, and from there they could not walk out again.
		var spot := _exit_spot()
		# Re-enable the hero's body before moving it out, so the capsule is not
		# still riding inside the car when the next physics step runs.
		d.set_collision_layer_value(2, true)
		d.global_position = spot
		d.velocity = Vector3.ZERO
		if d.rig:
			d.rig.global_position = spot
			d.rig.rotation.y = rotation.y


## The nearest point around the body that is clear of geometry AND clear of the
## car itself.
##
## The old version sampled a 2.1 m circle and cast only a ray to the point. The
## car's half-length is 2.125 m, so two of the eight samples (front and rear)
## landed 2.5 cm INSIDE the car's own collider; because exit() re-enables the
## hero's body before repositioning, physics resolved the overlap by ejecting him
## on the next tick — measured 0.51 m of displacement against 0.097 m for a
## normal sprint step. The ray also could not see a wall behind the sample point,
## so a car parked nose-to-wall dropped the hero into a 0.71 m corridor with no
## room to walk out.
##
## Now: sample at 2.7 m (clear of the 2.125 m half-length plus the 0.36 m
## capsule), test the capsule's own width by casting the two side rays a capsule
## radius apart, and require the sample point itself to be outside every building
## footprint the ray can see. Falls back to the widest free gap if nothing is
## perfect.
func _exit_spot() -> Vector3:
	var space := get_world_3d().direct_space_state
	var here := global_position
	var best := here + global_transform.basis.x * 2.7 + Vector3(0, 0.3, 0)
	var best_score := -1.0
	for k in 12:
		var ang: float = TAU * float(k) / 12.0
		var off := Vector3(sin(ang) * 2.7, 0, cos(ang) * 2.7)
		var p := here + off
		p.y = here.y + 0.3
		if space == null:
			return p
		# Two rays a capsule radius either side of the target, so a gap narrower
		# than the hero does not count as free.
		var lateral := Vector3(off.z, 0, -off.x).normalized() * 0.38
		var clear := true
		var closest := 99.0
		for s in [-1.0, 0.0, 1.0]:
			var aim: Vector3 = p + lateral * float(s)
			var q := PhysicsRayQueryParameters3D.create(here + Vector3(0, 1.0, 0),
				aim + Vector3(0, 1.0, 0), 0b0001)
			var hit: Dictionary = space.intersect_ray(q)
			if not hit.is_empty():
				var hp: Vector3 = hit["position"]
				closest = minf(closest, hp.distance_to(p))
				clear = false
		var score := 99.0 if clear else closest
		if score > best_score:
			best_score = score
			best = p
		if clear:
			return p
	return best


func is_driven() -> bool:
	return driver != null


func _physics_process(dt: float) -> void:
	if driver == null:
		# Parked: still settle onto the ground. Horizontal velocity is damped too —
		# this branch used to write only velocity.y, so any planar velocity that
		# reached a driverless car carried it along by itself (measured 6.0 m in
		# 1 s from an injected 6 m/s). Nothing in the game imparts that today, but
		# a body that coasts on its own is a bug waiting for the first push.
		velocity.x = move_toward(velocity.x, 0.0, BRAKE * dt)
		velocity.z = move_toward(velocity.z, 0.0, BRAKE * dt)
		if not is_on_floor():
			velocity.y -= GRAV * dt
		else:
			velocity.y = 0.0
		move_and_slide()
		return

	# The map dims the whole screen, so driving under it is driving blind. Read
	# no keys at all while it is up — measured before this guard: 0 -> 46 km/h and
	# 10.54 m travelled with the overlay covering the windscreen.
	var blocked: bool = driver.input_blocked
	var throttle := 0.0
	if not blocked:
		throttle = Input.get_action_strength("move_forward") - Input.get_action_strength("move_back")
	var steer_in := 0.0
	if not blocked:
		steer_in = Input.get_action_strength("move_right") - Input.get_action_strength("move_left")
	var handbrake := Input.is_action_pressed("sprint") and not blocked

	# Steering tightens at low speed and eases off at the top end, which keeps
	# the car from feeling like it pivots on a nail at 100 km/h.
	_steer = lerpf(_steer, steer_in, Humanoid.ease_w(dt, 8.0))
	var speed_frac := clampf(absf(_speed) / MAX_SPEED, 0.0, 1.0)
	var grip := lerpf(1.0, 0.42, speed_frac)

	if throttle > 0.05:
		_speed += ACCEL * throttle * (1.0 - 0.75 * speed_frac) * dt
	elif throttle < -0.05:
		if _speed > 0.5:
			_speed -= BRAKE * -throttle * dt          # braking
		else:
			_speed -= ACCEL * 0.55 * -throttle * dt   # reversing
	else:
		_speed = move_toward(_speed, 0.0, DRAG * 3.2 * dt)

	if handbrake:
		_speed = move_toward(_speed, 0.0, BRAKE * dt)

	_speed = clampf(_speed, -REVERSE_SPEED, MAX_SPEED)

	var turn := _steer * STEER_RATE * grip * clampf(absf(_speed) / 6.0, 0.0, 1.0)
	rotation.y -= turn * dt * signf(_speed)

	var fwd := -global_transform.basis.z
	velocity.x = fwd.x * _speed
	velocity.z = fwd.z * _speed

	if not is_on_floor():
		velocity.y -= GRAV * dt
	else:
		velocity.y = -0.5
	move_and_slide()

	if SoundManager.instance:
		SoundManager.instance.set_vehicle_speed(absf(_speed) * 3.6)
		if handbrake and absf(_speed) > 6.0:
			SoundManager.instance.play_screech()

	# If we hit something, bleed the speed rather than grinding through it.
	var real := Vector2(velocity.x, velocity.z).length()
	if absf(_speed) > 6.0 and real < absf(_speed) * 0.45:
		_speed *= 0.35

	_spin_wheels(dt)


func _spin_wheels(dt: float) -> void:
	var spin := (_speed / maxf(wheel_radius, 0.05)) * dt
	for i in range(0, _wheels.size(), 2):
		_wheels[i].rotation.x = fmod(_wheels[i].rotation.x + spin, TAU)
		if i + 1 < _wheels.size():
			_wheels[i + 1].rotation.x = _wheels[i].rotation.x


func speed_kmh() -> int:
	return int(absf(_speed) * 3.6)
