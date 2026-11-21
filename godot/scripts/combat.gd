class_name Combat
extends Node3D
## Owns the firearms and the encounters: aiming, shooting, hit resolution, and
## the Demogorgon that comes looking for you.
##
## Split out of main.gd so the mission loop did not have to grow a whole combat
## system. main talks to this through three calls: `set_hero` (a hero swapped),
## `update` (once a frame, from main's _process) and `try_fire`.
##
## HIT RESOLUTION is a raycast, not projectile physics. At 40-90 m with a
## 0.010-0.055 rad spread, a hitscan ray is what the player sees hit; a
## travelling bullet would be a second, slower answer to the same question and
## would need its own drop and lead modelling to be worth having.

const ENCOUNTERS_PATH := "res://data/encounters.json"
## Creatures are stripped of their collisions only after death; this is how far
## a corpse is allowed to lie before the player can walk through it.
const SPAWN_CLEARANCE := 26.0

var player: Player
var hud: Hud
var world: Node3D
var director: Director
var story: Story
var camera: Camera3D

var weapon: Weapon
var enemies: Array[Enemy] = []
## Mirrors Main.night, so the ambient hunt only runs after dark.
var night := false
var active_encounter := ""
var encounters: Array = []
var cleared: Dictionary = {}

var _defs_loaded := false
## Set when the hero is dead and the respawn timer is running.
var _respawn := 0.0
## The flash message cooldown, so shooting does not spam the toast.
var _hit_toast := 0.0


func setup(p: Player, h: Hud, w: Node3D, d: Director, s: Story, c: Camera3D) -> void:
	player = p
	hud = h
	world = w
	director = d
	story = s
	camera = c
	weapon = Weapon.new()
	weapon.name = "Weapon"
	# Parented to the WORLD (not the player) so it is not swept along by the
	# character's own transform: weapon.place() already publishes rig-local grip
	# points and the rig solves its hands to them.
	world.add_child(weapon)
	weapon.equip("revolver")
	_load_encounters()


## encounters.json on disk may be authored in either of two shapes: the
## compact one this system wants ({at, radius, enemies:[{pos,hp,speed}]}) or the
## content pipeline's ({trigger:{x,z,radius}, spawn:[{x,z}], kind, count, health,
## speed}). Both are normalised here rather than demanding the data be
## rewritten, because a fight that silently never spawns is far worse than ten
## lines of adapter.
func _load_encounters() -> void:
	encounters.clear()
	_defs_loaded = true
	if not FileAccess.file_exists(ENCOUNTERS_PATH):
		return
	var f := FileAccess.open(ENCOUNTERS_PATH, FileAccess.READ)
	if f == null:
		return
	var parsed: Variant = JSON.parse_string(f.get_as_text())
	if not (parsed is Dictionary):
		push_warning("encounters.json did not parse")
		return
	var list: Variant = (parsed as Dictionary).get("encounters", [])
	if not (list is Array):
		return
	for raw in (list as Array):
		var e := raw as Dictionary
		var req: Array = e.get("requires", [])
		var mid := String(e.get("mission", ""))
		# An encounter gated on a mission that does not exist in this build would
		# never fire, so say so once at load instead of at the end of the season.
		if mid != "" and story and story.by_id(mid).is_empty():
			push_warning("encounter %s needs unknown mission %s" % [e.get("id", "?"), mid])
		var at: Dictionary = e.get("at", {})
		var trig: Dictionary = e.get("trigger", {})
		var cx := float(at.get("x", trig.get("x", 0.0)))
		var cz := float(at.get("z", trig.get("z", 0.0)))
		var radius := float(e.get("radius", trig.get("radius", 32.0)))

		var specs: Array = []
		if e.has("enemies"):
			for s in (e.get("enemies", []) as Array):
				specs.append(s)
		else:
			var kind := String(e.get("kind", "demogorgon"))
			var hp := float(e.get("health", 320.0))
			var spd := float(e.get("speed", 1.0))
			# Their `speed` is metres per second; Enemy's speed_scale is a
			# multiplier over its own walk/run constants, so convert.
			spd = clampf(spd / 4.0, 0.5, 2.2)
			for p in (e.get("spawn", []) as Array):
				var sp: Dictionary = p
				specs.append({
					"pos": {"x": sp.get("x", cx), "z": sp.get("z", cz)},
					"hp": hp, "speed": spd, "kind": kind,
					"damage": float(e.get("damage", 14.0)),
				})
		encounters.append({
			"id": String(e.get("id", "")),
			"mission": mid,
			"requires": req,
			"at": {"x": cx, "z": cz},
			"radius": radius,
			"enemies": specs,
			"hud": String(e.get("hud", "")),
		})


## Hide whatever Weapon node the scene still owns and let the hands go.
##
## Idempotent: it is called every frame while `weapon` is null, and `set_shown` is
## a plain visibility assignment. Kept separate from `update` so the reason is
## testable in one place (`probe_weapon_visible.gd`).
func _retire_weapon() -> void:
	for c in world.get_children() if world != null else []:
		if c is Weapon:
			(c as Weapon).set_shown(false)
	if player != null and player.rig != null:
		player.rig.hold_on = false
		player.rig.hold_r = Vector3.ZERO
		player.rig.hold_l = Vector3.ZERO
		player.rig.hold_roll = Vector3.ZERO


## Called by main whenever the on-foot hero changes.
func set_hero(_key: String) -> void:
	if weapon:
		weapon.set_shown(player != null and player.in_vehicle == null and not player.dead)
	elif player != null and player.rig != null:
		player.rig.hold_on = false


# ---------------------------------------------------------------------------
#  Frame
# ---------------------------------------------------------------------------

func update(dt: float) -> void:
	# A NULL WEAPON MUST ALSO RETIRE THE ONE THAT IS STILL IN THE SCENE.
	#
	# `weapon = null` only clears this field. The `Weapon` node was added to the
	# world, not to the player, so it stays in the tree: measured with
	# `probe_weapon_visible.gd`, setting the field to null left the node in place
	# with all 23 revolver meshes `visible = true`, 0.418 m from the chest, and
	# FROZEN — it moved 0.000000 m over 30 frames while the chest moved 0.008878 m.
	# `rig.hold_on` was also still true, so the hero went on gripping a revolver
	# that no longer followed his hand. That floating gun is what shows up beside
	# the character in every close-up probe that nulls the weapon.
	#
	# Any probe or test that wants an unarmed hero has to get an unarmed hero, so
	# the null path hides the node it can no longer drive and releases the grip.
	if weapon == null or player == null:
		_retire_weapon()
		return
	weapon.tick(dt)
	_hit_toast = maxf(0.0, _hit_toast - dt)

	var in_scene := director != null and director.active
	for enemy in enemies:
		enemy.set_scene_paused(in_scene)
	var can_hold := player.in_vehicle == null and not in_scene and not player.dead
	weapon.set_shown(can_hold)
	if not can_hold:
		if player.rig:
			player.rig.hold_on = false
		_tick_enemies(dt)
		_tick_respawn(dt)
		_tick_ambient_hunt(dt)
		return

	# --- aiming ---------------------------------------------------------
	var p := player
	var h := 1.70
	if p.rig:
		h = float(p.rig.height)
	var chest := h * 0.72
	# Right mouse is aim-down-sights: the gun comes up to the eye line and the
	# hero's facing snaps to the camera, so the muzzle and the reticle agree.
	# `Input.is_action_pressed` rather than `just_pressed` — ADS is held, not tapped.
	weapon.aiming = Input.is_action_pressed("aim")
	if weapon.aiming and p.rig:
		p.rig.rotation.y = lerp_angle(p.rig.rotation.y, p.yaw + PI,
			Humanoid.ease_w(dt, 14.0))
	weapon.place(p.rig, chest, p.pitch, h / 1.80)
	_apply_hands(p, h)
	if hud:
		hud.set_weapon_name(String(weapon.def.get("name", "")))
		hud.set_ammo(weapon.ammo, weapon.reserve, weapon.reloading)
	_tick_enemies(dt)
	_tick_respawn(dt)
	_check_encounters()
	_tick_ambient_hunt(dt)

	if Input.is_action_just_pressed("attack"):
		try_fire()
	if Input.is_action_just_pressed("reload"):
		if weapon.start_reload():
			hud.flash("装填中", 1.0)
	if Input.is_action_just_pressed("swap_weapon"):
		_cycle_weapon()


func _apply_hands(p: Player, h: float) -> void:
	if p.rig == null:
		return
	var s := h / 1.80
	# The grip points come out of weapon.place() in the same rig-local frame the
	# rig's own IK works in. A right-handed hero holds the pistol grip; the fore
	# hand only reaches the pump on the long guns.
	p.rig.hold_on = true
	p.rig.hold_r = weapon.grip_point
	# weapon.place() already decided whether the fore hand can reach: it publishes
	# a zero fore point when the gun is too long for this hero's arm. Left at
	# Vector3.ZERO the rig keeps the left arm hanging, which is the correct pose
	# for a kid with a 1.07 m shotgun.
	p.rig.hold_l = weapon.fore_point
	# The bore, in the rig's own frame. The hands take their roll from it, so a
	# two-handed carry grips the gun along its actual axis instead of whatever
	# orientation the shortest-arc IK happened to leave the wrist in.
	p.rig.hold_roll = weapon.aim_dir
	p.rig.aim_pitch = p.pitch


func _cycle_weapon() -> void:
	var i := Weapon.ORDER.find(weapon.id)
	var next := String(Weapon.ORDER[(i + 1) % Weapon.ORDER.size()])
	weapon.equip(next)
	hud.flash("切换：" + String(weapon.def["name"]))


# ---------------------------------------------------------------------------
#  Shooting
# ---------------------------------------------------------------------------

func try_fire() -> bool:
	if player == null or weapon == null or player.in_vehicle or player.dead:
		return false
	if director != null and director.active:
		return false
	if not weapon.fire():
		return false

	var origin: Vector3 = camera.global_position
	var dir: Vector3 = player.aim_direction()
	var spread := float(weapon.def["spread"])
	var pellets := int(weapon.def["pellets"])
	var dmg := float(weapon.def["damage"])
	var maxr := float(weapon.def["range"])
	var hits: Dictionary = {}
	# A creature is hit once per pellet, so a shotgun at 3 m lands 8 x 13 = 104
	# damage on one target while still spreading across two at 15 m.
	for i in pellets:
		var d := dir
		if spread > 0.0:
			d = (dir + _random_cone(spread)).normalized()
		var e := _ray_enemy(origin, d, maxr)
		if e != null:
			hits[e] = float(hits.get(e, 0.0)) + dmg
		else:
			# Nothing hit: draw a spark where the round lands so the player can
			# see the shot went somewhere. Without it a miss is silent.
			_pass_impact(origin, d, maxr)
	for e in hits.keys():
		var en := e as Enemy
		en.take_damage(float(hits[e]), player.global_position)
		_hit_toast = 0.25
	# Recoil into the hero's look and the weapon's own kick.
	player.pitch = clampf(player.pitch + float(weapon.def["recoil"]) * 0.0016, -1.35, 1.05)
	if hud:
		hud.set_ammo(weapon.ammo, weapon.reserve, weapon.reloading)
	return true


func _random_cone(spread: float) -> Vector3:
	var a := randf() * TAU
	var r := sqrt(randf()) * spread
	return Vector3(cos(a) * r, sin(a) * r, 0.0)


func _ray_enemy(from: Vector3, dir: Vector3, maxr: float) -> Enemy:
	var space := get_world_3d().direct_space_state
	if space == null:
		return null
	var to := from + dir * maxr
	# World + actor. The enemy's capsule is on the actor layer; the hero's own
	# body is excluded by RID so a shot never hits the shooter.
	var q := PhysicsRayQueryParameters3D.create(from, to, 0b0101)
	q.exclude = [player.get_rid()] if player else []
	var hit: Dictionary = space.intersect_ray(q)
	if hit.is_empty():
		return null
	var col: Object = hit.get("collider")
	if col is Enemy:
		return col as Enemy
	return null


func _pass_impact(from: Vector3, dir: Vector3, maxr: float) -> void:
	var space := get_world_3d().direct_space_state
	if space == null:
		return
	var q := PhysicsRayQueryParameters3D.create(from, from + dir * maxr, 0b0001)
	var hit: Dictionary = space.intersect_ray(q)
	if hit.is_empty():
		return
	var p: Vector3 = hit["position"]
	var n: Vector3 = hit.get("normal", Vector3.UP)
	var mi := MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 0.035
	sm.height = 0.07
	mi.mesh = sm
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(1.0, 0.74, 0.36)
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mi.material_override = m
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	world.add_child(mi)
	mi.global_position = p + n * 0.02
	var tw := mi.create_tween()
	tw.set_parallel(true)
	tw.tween_property(mi, "scale", Vector3.ONE * 0.2, 0.35)
	tw.tween_property(mi, "global_position", p + n * 0.05, 0.35)
	tw.chain().tween_callback(mi.queue_free)


# ---------------------------------------------------------------------------
#  Encounters
# ---------------------------------------------------------------------------

func _unlocked(enc: Dictionary) -> bool:
	for r in (enc.get("requires", []) as Array):
		if not cleared.has(String(r)):
			return false
	# UNLOCKED, not DONE. Gating on "the mission is finished" meant the monster
	# only appeared AFTER the conversation about the monster: the deer scene in
	# Mirkwood plays, and then, once you have walked away, the thing that made
	# the deer is standing in the woods you already searched. The chapter gate is
	# the right point — when the errand becomes available, the woods are live.
	var mid := String(enc.get("mission", ""))
	if mid != "" and story:
		var m := story.by_id(mid)
		if m.is_empty() or not story.unlocked(m):
			return false
	return true


func _check_encounters() -> void:
	if active_encounter != "":
		return
	# In a cutscene or a car, no creature spawns: a fight starting under a
	# subtitle band is unreadable, and being dragged out of a car by an invisible
	# raycast is worse.
	if director != null and director.active:
		return
	if player.in_vehicle != null:
		return
	for enc in encounters:
		var e := enc as Dictionary
		var id := String(e.get("id", ""))
		if id == "" or cleared.has(id) or not _unlocked(e):
			continue
		var at: Dictionary = e.get("at", {})
		var c := Vector3(float(at.get("x", 0)), 0.0, float(at.get("z", 0)))
		var rad := float(e.get("radius", 30.0))
		if Vector2(player.global_position.x - c.x, player.global_position.z - c.z).length() > rad:
			continue
		_spawn_encounter(e)
		return


func _spawn_encounter(enc: Dictionary) -> void:
	active_encounter = String(enc.get("id", ""))
	var list: Array = enc.get("enemies", [])
	for spec in list:
		var sp := spec as Dictionary
		var pos: Dictionary = sp.get("pos", {})
		var v := Vector3(float(pos.get("x", 0)), 1.2, float(pos.get("z", 0)))
		# Never drop a creature on top of the hero: that is an unavoidable hit,
		# not a fight. Push it out along the radial from the player instead.
		var away := v - player.global_position
		away.y = 0.0
		if away.length() < 9.0:
			if away.length() < 0.1:
				away = Vector3(1, 0, 0)
			v = player.global_position + away.normalized() * 11.0
			v.y = 1.2
		var kid := String(sp.get("kind", "demogorgon"))
		if kid != "demogorgon" and kid != "soldier":
			push_warning("encounter enemy kind '%s' unknown; using demogorgon" % kid)
			kid = "demogorgon"
		# Soldiers are men: they are shorter, shoot from further off and die faster
		# than the thing from the Upside Down. The data carries no per-kind numbers,
		# so the defaults live here.
		var hp := float(sp.get("hp", 320.0 if kid == "demogorgon" else 140.0))
		var spd := float(sp.get("speed", 1.0))
		var dmg := float(sp.get("damage", 14.0 if kid == "demogorgon" else 9.0))
		_spawn_enemy(v, hp, spd, dmg, kid)
	if hud:
		hud.flash("它来了", 2.2)


func _spawn_enemy(pos: Vector3, hp: float, spd: float, dmg: float,
		kind := "demogorgon") -> Enemy:
	var e := Enemy.new()
	e.kind = kind
	e.target = player
	e.world = world
	e.max_health = hp
	e.health = hp
	e.speed_scale = spd
	e.swipe_damage = dmg
	add_child(e)
	e.global_position = pos
	e.died.connect(_on_enemy_died)
	e.hurt.connect(_on_enemy_hurt)
	enemies.append(e)
	return e


func _on_enemy_died(enemy: Enemy) -> void:
	enemies.erase(enemy)
	if hud:
		hud.flash("它倒下了", 2.0)
	if active_encounter != "" and enemies.is_empty():
		var enc := _find_encounter(active_encounter)
		var prompt := String(enc.get("hud", ""))
		cleared[active_encounter] = true
		active_encounter = ""
		if hud and prompt != "":
			hud.flash(prompt, 3.0)


func _on_enemy_hurt(_enemy: Enemy, _amount: float) -> void:
	if hud and _hit_toast <= 0.0:
		hud.flash("命中", 0.3)


func _find_encounter(id: String) -> Dictionary:
	for e in encounters:
		if String((e as Dictionary).get("id", "")) == id:
			return e as Dictionary
	return {}


func _tick_enemies(dt: float) -> void:
	for e in enemies.duplicate():
		if e.state == "dead":
			enemies.erase(e)
			continue
		# The creature that loses the player for long enough gives up and is
		# removed, so a fight never becomes an unwinnable chase across the map.
		if e.distance_to_player() > 140.0:
			e.queue_free()
			enemies.erase(e)
	# Surviving a wipe resets the encounter so it can be re-entered later, but
	# only after the player has walked out of the radius.
	if active_encounter != "" and enemies.is_empty():
		var enc := _find_encounter(active_encounter)
		var at: Dictionary = enc.get("at", {})
		var c := Vector3(float(at.get("x", 0)), 0.0, float(at.get("z", 0)))
		if Vector2(player.global_position.x - c.x, player.global_position.z - c.z).length() > float(enc.get("radius", 30.0)) + 8.0:
			active_encounter = ""


## Ambient hunt: at night, out in the woods or on open ground, something may find
## the player even when no encounter is placed there.
##
## Without this the town was safe between the eight scripted encounter points,
## so "walk around Hawkins and meet a monster" — the brief's free-roam premise —
## could only ever happen in eight spots. This is deliberately slow and quiet:
## one creature at a time, at least HUNT_COOLDOWN seconds apart, never inside a
## building, and never while the player is in a scene or a car.
const HUNT_MAX_ALIVE := 1
const HUNT_COOLDOWN := 45.0
const HUNT_RANGE := 34.0

var _hunt_cd := 12.0


func _tick_ambient_hunt(dt: float) -> void:
	_hunt_cd = maxf(0.0, _hunt_cd - dt)
	if _hunt_cd > 0.0 or not night or player.dead:
		return
	if enemies.size() >= HUNT_MAX_ALIVE:
		return
	if director != null and director.active:
		return
	if player.in_vehicle != null:
		return
	if active_encounter != "":
		return
	# Only where there is room for a creature to come at the hero: not in the
	# middle of the road in front of the police station, and not underground.
	var spot := player.global_position
	var space := get_world_3d().direct_space_state
	if space == null:
		return
	var ang := randf() * TAU
	var dist := HUNT_RANGE * (0.75 + randf() * 0.45)
	var want := spot + Vector3(cos(ang), 0, sin(ang)) * dist
	want.y = 0.6
	# Drop it on the ground: a creature spawned at a fixed height floats or sinks
	# depending on the terrain, and a body hanging in the air is worse than none.
	for i in 4:
		var q := PhysicsRayQueryParameters3D.create(want + Vector3(0, 6.0, 0),
			want + Vector3(0, -6.0, 0), 0b0001)
		var hit := space.intersect_ray(q)
		if hit.is_empty():
			return
		want = hit["position"] + Vector3(0, 0.1, 0)
		break
	# The hero must be able to SEE where it will come from, or it is just a
	# health bar dropping with nothing on screen.
	var los := PhysicsRayQueryParameters3D.create(
		player.global_position + Vector3(0, 1.3, 0), want + Vector3(0, 1.6, 0), 0b0001)
	if not space.intersect_ray(los).is_empty():
		return
	_hunt_cd = HUNT_COOLDOWN
	_spawn_enemy(want, 320.0, 1.0, 14.0)
	if hud:
		hud.flash("林子里有动静", 2.0)


func _tick_respawn(dt: float) -> void:
	if not player.dead:
		return
	_respawn += dt
	if hud and _respawn < 0.05:
		hud.flash("你倒下了…", 3.0)
	if _respawn < 2.4:
		return
	_respawn = 0.0
	_settle_player()


## Put the hero back on their feet at the nearest safe spot. The brief is free
## roam, so death is a setback, not a game over: the hero wakes up where they
## fell rather than at the start of the town.
func _settle_player() -> void:
	player.heal_full()
	player.rig.rotation.x = 0.0
	# Push the hero out of any creature's reach before giving control back.
	for e in enemies:
		var away := player.global_position - e.global_position
		away.y = 0.0
		if away.length() < 6.0:
			player.global_position += away.normalized() * 8.0 if away.length() > 0.1 else Vector3(8, 0, 0)
	if hud:
		hud.flash("你醒了过来", 2.4)


func ammo_state() -> Array:
	if weapon == null:
		return [0, 0, false]
	return [weapon.ammo, weapon.reserve, weapon.reloading]
