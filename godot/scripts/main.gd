extends Node3D
## Game root: builds the town, spawns the player, owns the mission loop.
##
## Mission flow, as in the browser build and as the user asked (many small
## pickups rather than one long chapter):
##   * the story tracker shows the next unlocked errand
##   * walking within 14 m of its marker starts its scene
##   * the scene plays with subtitles, lip-sync and gestures
##   * finishing it marks the mission done and unlocks whatever it gates
##
## Free roam is the default state: Z opens the map anywhere, Tab swaps hero,
## and nothing forces the player toward the next marker.

const REACH := 14.0
## How many unfinished errands get a beacon at once. The season opens two to five
## at a time, so this is a cap on clutter, not on freedom.
const MAX_MARKERS := 6
## A ray hit closer than this to the hero's chest is the hero standing against a
## wall (or the ray beginning inside one), not a wall between him and the marker.
##
## This has to be SMALLER than the stand-off his body can actually hold. The
## capsule radius is 0.36 m and the ray starts on its axis at chest height, so the
## closest a wall face can ever be to the ray origin is 0.36 m. The first version
## used 0.45 m, which is bigger than that: a hero pressed against a building with
## that building between him and the marker produced a hit at ~0.36 m, was
## forgiven as "grazing his own body", and the conversation started through the
## wall. 0.35 leaves the start-inside-a-wall case (hit at ~0) forgiven while any
## real wall in front is caught.
const SIGHT_FORGIVE := 0.35
const HERO_COLORS := {
	"mike": Color(0.50, 0.83, 1.0),
	"hopper": Color(0.91, 0.69, 0.42),
	"eleven": Color(1.0, 0.48, 0.42),
	"nancy": Color(0.95, 0.42, 0.72),
}

var world: Node3D
var builder: WorldBuilder
var player: Player
var hud: Hud
var director: Director
var story: Story
var camera: Camera3D
var combat: Combat
var ground_texture: Texture2D

var hero_key := "mike"
var vehicles: Array[Vehicle] = []
var sun: DirectionalLight3D
var env_node: WorldEnvironment
var night := false

var _marker_mesh: Node3D
## Every beacon currently in the world (the primary errand plus the ambient ones
## for other unlocked errands). See _place_marker.
var _beacons: Array[Node3D] = []
## Legacy single flag, kept only so older probes that read it do not crash.
var _armed := false
var _pending := ""
var _season_done := false
## An errand does not fire the instant the previous one ends with the hero still
## standing on the spot: nine marker pairs sit inside each other's 14 m radius.
## The block is PER MISSION ID — a single shared flag made walking away from one
## marker arm all of them, so the next conversation could start without the
## player ever approaching it. Cleared when the hero leaves that marker's radius.
var _blocked_ids: Dictionary = {}
var _map_tex: Texture2D
var _nearest_car: Vehicle
## Set when a mission forces a cast change while its scene is still playing.
var _swap_after_scene := ""

# --- adaptive quality ladder ------------------------------------------------
## The brief is "image quality need not be AAA, smoothness must be". So the frame
## budget is held by spending image quality in a fixed priority order, cheapest
## loss first — not by dropping frames.
##
## MEASURED on the integrated GPU this is developed against (perf_matrix.log,
## median frame time, 1600x900):
##     baseline                   133.58 ms
##     no SSIL                    100.00 ms   (-34)
##     no SSIL, no SSAO            70.00 ms   (-63)
##     ... + no shadows            62.97 ms   (-71)
##     resolution 0.6              57.72 ms   (-76)
##
## That last line is the important one and it corrected an assumption: resolution
## alone does NOT reach the budget. 0.6 scale still costs 57.7 ms, because the
## post chain is a fixed per-frame cost that a smaller raster only partly shrinks.
## A resolution-only controller therefore pins itself at its floor and still
## misses 30 fps — verified, it sat at scale 0.55 with a 65.8 ms EMA. The frame
## can only be bought by ALSO giving up post effects, so the controller walks a
## ladder instead of one slider.
##
## Order is set by MEASURED cost, not by taste. Interleaved measurement of the
## combined states (probe_ladder_combined.gd, 3 reps, ~55-135 ms with no overlap
## between neighbouring rows):
##     resolution 1.00 -> 0.55   -45.6 ms   <-- by far the biggest lever
##     SSIL off                   -0.0 ms   <-- costs nothing; not worth giving up
##     SSAO off                  -29.1 ms   <-- the real post cost
##     shadow splits 2 -> 1       -4.0 ms
##     fog off                    +0.2 ms   <-- actually free
##     resolution 0.55 -> 0.45    -6.0 ms
##
## The first ladder ordered these by "what looks least important", which put SSIL
## (-0 ms) and fog (+0.2 ms) ahead of SSAO (-29 ms): it softened the image twice
## for no gain before touching the one effect that mattered. Cost order is the
## only defensible order. Fog and SSIL stay ON at every tier because giving them
## up buys nothing measurable.
## 55 ms, which is what the ladder floor actually achieves on this hardware —
## measured, not aspired to: at 0.45 render scale, SSAO off, one shadow split and
## a 50 m cascade the converged frame is 53.0 ms (18.9 fps, spread 1.097, zero
## hitches; probe_converged.gd). Setting the budget below that would pin the
## controller at its floor making a decision it can never satisfy.
##
## This is an honest ceiling, not a target: ~45 ms of the remaining 53 is the raw
## cost of drawing the town on an Intel UHD 620 — geometry, materials, shadow
## casters — and no setting in the ladder touches it. A discrete GPU clears the
## budget at full resolution and the controller never engages.
const RES_BUDGET_MS := 55.0
const RES_SCALE_MIN := 0.45
const RES_SCALE_MAX := 1.0
const RES_STEP := 0.05
const RES_COOLDOWN := 0.6      # s between changes; prevents oscillation
## Tier 1 = SSAO off, tier 2 = one shadow split. No tier drops SSIL or fog.
const QUALITY_MAX_TIER := 2
## Starts at full resolution so the first impression is the sharp one; the
## controller only ever takes quality AWAY, and only for frames it can measure.
var _res_scale := 1.0
var _res_cooldown := 0.0
var _res_ema := 0.0            # smoothed frame time; raw dt is too noisy to steer on
var _res_samples := 0
var _quality_tier := 0
var _res_headroom := 0.0       # seconds of sustained headroom before climbing back


func _ready() -> void:
	randomize()
	_setup_environment()
	DisplayServer.window_set_vsync_mode(DisplayServer.VSYNC_ENABLED)

	# --- world ---
	world = Node3D.new()
	world.name = "World"
	add_child(world)

	# --- audio (3A procedural & ambient sound manager) ---
	var sm := SoundManager.new()
	sm.name = "SoundManager"
	add_child(sm)
	builder = WorldBuilder.new()
	# The cleaned atlas, when it exists, is the same 5376x3072 drawing with the
	# 2D map's hedge/fence glyphs painted out (tools/hedge_strips.py). Those
	# glyphs are a MAP symbol: a dashed teal line with a black outline. Flat on a
	# ground quad at 1.25 m they read as giant green chevrons lying on the road.
	# Real 3D hedges are placed from data/hedges.json in their place, so the
	# paint must go or the town shows each hedge twice.
	#
	# Same pixel grid as the original, so every roof rect and facade UV in
	# town.json still lands on the right texels.
	var clean := "res://assets/world/hawkins_world.clean.png"
	if ResourceLoader.exists(clean):
		builder.ground_texture = load(clean)
		print("[world] ground atlas: cleaned (hedge glyphs removed)")
	else:
		builder.ground_texture = load("res://assets/world/hawkins_world.png")
	builder.tree_fir = load("res://assets/trees/fir_tree.glb")
	builder.tree_broad = load("res://assets/trees/tree_broad.glb")
	# Species mix: [scene, height_m]. These twelve are the web build's smaller
	# trees, which never reached this project; unlike the two originals their
	# leaf atlases are RGBA, so the foliage actually survives the alpha scissor.
	# Heights are the real sizes these models represent - pines and firs taller
	# than oaks, saplings and shrubs low enough to see over.
	var mix := [
		["res://assets/trees/pine_tall.glb", 13.0],
		["res://assets/trees/fir_medium.glb", 9.0],
		["res://assets/trees/pine_sapling.glb", 3.2],
		["res://assets/trees/fir_sapling.glb", 2.4],
		["res://assets/trees/oak_large.glb", 11.0],
		["res://assets/trees/oak_medium.glb", 7.5],
		["res://assets/trees/oak_young.glb", 4.0],
		["res://assets/trees/elm_medium.glb", 8.0],
		["res://assets/trees/shrub_bush.glb", 1.6],
		["res://assets/trees/shrub_small.glb", 1.2],
		["res://assets/trees/shrub_groundcover.glb", 0.7],
		["res://assets/trees/stump.glb", 0.9],
	]
	for e in mix:
		var ps := load(String(e[0])) as PackedScene
		if ps:
			builder.tree_mix.append([ps, float(e[1])])
	world.add_child(builder)
	ground_texture = builder.ground_texture

	# --- camera ---
	camera = Camera3D.new()
	camera.fov = 62.0
	camera.far = 1600.0
	world.add_child(camera)

	# --- story ---
	story = Story.new()
	story.name = "Story"
	add_child(story)
	story.load_story()
	story.load_progress()

	# --- hud (before the player: spawning a hero writes to the hero card) ---
	hud = Hud.new()
	add_child(hud)

	# --- player ---
	player = Player.new()
	player.camera = camera
	player.world = world
	player.world_builder = builder
	add_child(player)
	_spawn_hero(hero_key, Vector3(-104, 0.2, -108))

	director = Director.new()
	director.player = player
	director.hud = hud
	director.camera = camera
	director.world = world
	add_child(director)
	director.scene_finished.connect(_on_scene_finished)

	# --- combat (firearms + encounters) ---
	combat = Combat.new()
	combat.name = "Combat"
	world.add_child(combat)
	combat.setup(player, hud, world, director, story, camera)
	combat.set_hero(hero_key)

	story.mission_done.connect(func(_id): pass)
	_spawn_vehicles()
	_place_marker()
	_refresh_hud()
	Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	hud.flash("WASD 移动 · Shift 奔跑 · 左键开枪 · R 装填 · 1/2/3 换枪")


## Cars parked around the places the story already visits, so a hero can always
## find one nearby instead of walking the length of Indiana.
func _spawn_vehicles() -> void:
	var spots := [
		[-96.0, -100.0, 0.35],    # Wheeler house street, clear of the spawn point
		[-30.0, 66.0, 0.0],       # Hawkins PD
		[24.0, 24.0, 1.2],        # downtown
		[123.6, -30.1, -0.6],     # Woodland road, outside the office block
		[64.0, 30.0, 2.4],        # pool
		[210.0, 90.0, 0.9],       # school
	]
	var palette := [
		Color(0.70, 0.15, 0.13), Color(0.16, 0.32, 0.55),
		Color(0.82, 0.74, 0.52), Color(0.22, 0.36, 0.24),
		Color(0.55, 0.55, 0.58), Color(0.30, 0.18, 0.14),
	]
	for i in spots.size():
		var s: Array = spots[i]
		var v := Vehicle.new()
		v._body_color = palette[i % palette.size()]
		world.add_child(v)
		v.global_position = Vector3(float(s[0]), 0.7, float(s[1]))
		v.rotation.y = float(s[2])
		vehicles.append(v)


func _setup_environment() -> void:
	var we := WorldEnvironment.new()
	env_node = we
	var env := Environment.new()
	env.background_mode = Environment.BG_SKY
	var sky := Sky.new()
	var mat := ProceduralSkyMaterial.new()
	mat.sky_top_color = Color(0.26, 0.42, 0.65)
	mat.sky_horizon_color = Color(0.60, 0.70, 0.78)
	mat.ground_bottom_color = Color(0.22, 0.26, 0.20)
	mat.ground_horizon_color = Color(0.46, 0.50, 0.46)
	# Measured on the rendered frames: 25% of the image was above 0.95 luminance
	# and nearly all of it was sky. The procedural sky at energy 1.0 sits well
	# over 1.0 after ACES, so the horizon clipped to paper white and the town
	# lost its backdrop. 0.55 puts the daytime sky back under the clip point
	# while keeping it clearly brighter than the ground.
	# 0.55 was measured against the old exposure of 0.82. The exposure is now
	# 0.66, so the sky is scaled with it (0.55 * 0.66/0.82 = 0.44) and stays the
	# brightest thing in the frame, which a real daylight sky is.
	mat.sky_energy_multiplier = 0.44
	# A clean two-stop gradient was the loudest "prototype" tell in every frame:
	# real sky over Hawkins has cloud in it. The sheet is generated by
	# tools/sky_clouds.py as a tileable fbm field, with coverage in alpha -
	# ProceduralSkyMaterial reads the alpha channel, not the luminance, so an
	# opaque RGB cloud image would read as 100% overcast.
	var cloud_path := "res://assets/world/sky_clouds.png"
	if ResourceLoader.exists(cloud_path):
		mat.sky_cover = load(cloud_path)
		mat.sky_cover_modulate = Color(0.93, 0.95, 0.98, 1.0)
	sky.sky_material = mat
	env.sky = sky
	# A character on the sun's shadow side rendered as a black cut-out: mike's
	# jacket and jeans are 73% below 0.15 luminance, and at sky-ambient 0.50 the
	# whole front of the figure fell under ACES to solid black
	# (shots/_zoom/litab.png, first two panels, versus the same mesh with vertex
	# textures unlit, last two). The town's exposure is measured against the APK's
	# own road grey and must not move, so only the AMBIENT is raised here: it lifts
	# the shadow side, and because the sky is the source it stays blue-neutral
	# rather than flattening the sunlit facades.
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	# 0.50 -> 0.78. Measured on the hero close-up: at 0.50 the jacket's front sat
	# below the ACES toe and read as pure black; at 0.78 the denim, the red shirt
	# and the collar are all present while the road still measures 0.46.
	env.ambient_light_energy = 0.78
	# ACES with no exposure trim still lifts midtones.
	#
	# 0.82 was the value that put the road back at the grey the atlas stores - but
	# storing a grey is not the same as rendering a street. Measured on the frame
	# at 0.82: asphalt p50 0.63, pavement 0.38, sky 0.73. A road at 0.63 is
	# brighter than a sunlit pavement has any business being, and the whole lower
	# half of the frame reads as overcast snow. tools/probe_tone_sweep.gd swept
	# exposure x (sun, ambient) from this pose: at 0.66 / 1.18 / 0.50 the road
	# lands at 0.46 and the sky at 0.60, which is the ordering a photograph of
	# this street has, while the brick facades keep their detail.
	env.tonemap_exposure = 0.66
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.fog_enabled = true
	env.fog_light_color = Color(0.66, 0.73, 0.77)
	env.fog_density = 0.0016
	env.fog_sky_affect = 0.35

	# Ambient occlusion. Every object in the town was floating on a uniformly lit
	# floor: a bush, a car and a building all met the ground at the same value as
	# the ground itself, so nothing had a contact shadow and everything read as
	# pasted on. A directional shadow cannot fix that - it only darkens where the
	# sun is blocked, and on an overcast-bright floor the shadow is short and
	# pale. SSAO darkens the crevices the sun reaches anyway.
	#
	# radius is in metres: 1.2 m is the scale of a kerb, a bush base or the gap
	# under a car. intensity 1.8 / power 1.5 was picked by rendering: at 1.0 the
	# effect was invisible at 1080p, at 3.0 the road under every building turned
	# into a black band.
	# Measured after wiring it up: at intensity 8.0 only 1.3% of the lower frame
	# moved by more than 0.05, and what did move was a soft blotch - the ground is
	# one huge flat quad, so there is very little depth discontinuity for SSAO to
	# find, and cranking it up buys smudge rather than contact. The honest numbers
	# are the ones below: subtle, but they do darken where a wall meets the floor.
	env.ssao_enabled = true
	env.ssao_radius = 1.6
	env.ssao_intensity = 2.2
	env.ssao_power = 2.0
	env.ssao_detail = 0.5
	env.ssao_light_affect = 0.1
	# SSIL is the indirect half: light bouncing out of the crevice, which keeps
	# an occluded corner from going flat black. Small energy - this is a
	# corridor of bounce light, not a second sun.
	env.ssil_enabled = true
	env.ssil_radius = 2.4
	env.ssil_intensity = 0.55
	env.ssil_normal_rejection = 1.0
	we.environment = env
	add_child(we)

	sun = DirectionalLight3D.new()
	sun.name = "Sun"
	sun.rotation_degrees = Vector3(-52, 38, 0)
	sun.light_color = Color(1.0, 0.96, 0.88)
	sun.light_energy = 1.18
	sun.shadow_enabled = true
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
	sun.directional_shadow_max_distance = 160.0
	sun.shadow_bias = 0.045
	sun.shadow_normal_bias = 1.2
	add_child(sun)


func _spawn_hero(key: String, pos: Vector3) -> void:
	hero_key = key
	var r := Rig.new()
	if not r.build(key):
		push_error("hero rig failed: " + key)
		return
	if player.rig:
		player.rig.queue_free()
	world.add_child(r)
	r.global_position = pos
	# PI, not 0. The camera parks on the +Z side of the hero and looks along -Z
	# (player.update_camera), and every rig's face is its local +Z, so yaw PI
	# turns the hero's back to the lens. Yaw 0 would face him straight at the
	# camera on the opening frame.
	r.rotation.y = PI
	r.visible = player.in_vehicle == null
	player.rig = r
	player.global_position = pos + Vector3(0, 0.1, 0)
	hud.set_hero(String(story.heroes.get(key, {}).get("full", key)),
		HERO_COLORS.get(key, Color.WHITE))
	if combat:
		combat.set_hero(key)


## Put beacons on every errand that is currently unlocked, not just the next one.
##
## The brief is a town you can walk around in; a single scripted marker turned it
## into a corridor. With the season's gates opened a few at a time, all of them
## being visible lets the player pick up the thread they are standing nearest —
## which is also how the show's episodes interleave. Capped at MAX_MARKERS so a
## late save does not light up twenty columns across Hawkins.
func _place_marker() -> void:
	for b in _beacons:
		if is_instance_valid(b):
			b.queue_free()
	_beacons.clear()
	_marker_mesh = null
	var list := story.available()
	# Nearest first, so the cap keeps the errands the player can actually reach.
	var here := player.global_position
	list.sort_custom(func(a, b):
		var pa: float = story.marker_world(a).distance_to(here)
		var pb: float = story.marker_world(b).distance_to(here)
		return pa < pb)
	var shown := mini(list.size(), MAX_MARKERS)
	for i in shown:
		var m: Dictionary = list[i]
		var b := _make_beacon(story.marker_world(m), i == 0)
		# The active errand's own beam is taller and brighter than the ambient
		# ones, so "where do I go next" is still answerable at a glance.
		b.set_meta("primary", i == 0)
		world.add_child(b)
		_beacons.append(b)
		if i == 0:
			_marker_mesh = b


## A soft vertical light column with a ring on the ground: readable from a
## distance without a HUD arrow, and it does not obscure the street.
##
## `primary` draws the tall bright column for the errand the HUD is pointing at;
## the others get a shorter, dimmer beam and a smaller ring, so six of them can
## stand across town without turning the streets into a laser show.
func _make_beacon(p: Vector3, primary := true) -> Node3D:
	var root := Node3D.new()
	root.position = p

	var col := CylinderMesh.new()
	col.top_radius = 0.55 if primary else 0.26
	col.bottom_radius = 0.75 if primary else 0.38
	col.height = 22.0 if primary else 9.0
	var mi := MeshInstance3D.new()
	mi.mesh = col
	mi.position.y = col.height * 0.5
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(1.0, 0.84, 0.42, 0.16) if primary else Color(1.0, 0.86, 0.56, 0.085)
	mat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	mat.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	mat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	mi.material_override = mat
	mi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(mi)

	var ring := TorusMesh.new()
	ring.inner_radius = 2.1
	ring.outer_radius = 2.5
	var rmi := MeshInstance3D.new()
	rmi.mesh = ring
	rmi.position.y = 0.08
	var rmat := StandardMaterial3D.new()
	rmat.albedo_color = Color(1.0, 0.82, 0.36, 0.75)
	rmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	rmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	rmi.material_override = rmat
	rmi.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	root.add_child(rmi)
	return root


func _refresh_hud() -> void:
	var m := story.next_mission()
	if m.is_empty():
		hud.set_objective("第一季 完成", "全部 %d 个任务已做完" % story.total())
	else:
		hud.set_objective(
			"%s · %s" % [String(m.get("act", "")), String(m.get("title", ""))],
			String(m.get("objective", "")))
	hud.set_counter(story.done_count(), story.total())
	# map data
	var list: Array = []
	for mm in story.missions:
		var d: Dictionary = (mm as Dictionary).duplicate()
		d["_done"] = story.is_done(String(mm.get("id", "")))
		d["_avail"] = (not d["_done"]) and story.unlocked(mm)
		list.append(d)
	hud.set_map_data(list, player.global_position, Vector2(672, 384), ground_texture)


func _process(dt: float) -> void:
	if director.active:
		director.update_cutscene_camera(dt)
		# The hero gets a downloaded clip during a scene too. Until now only the
		# listener did, so the camera cut between a clip-driven partner and a
		# procedurally-stood hero — visibly two different qualities of animation in
		# the same shot, which is what the capture showed.
		#
		# `idle` when listening, `talk` when the hero has the line. Both are chosen
		# once per state change: `play_action` early-outs on the same action.
		if player.rig != null:
			var hero_want := "talk" if director.hero_talking() else "idle"
			if player.rig.mocap_action != hero_want:
				if player.rig.play_action(hero_want):
					player.rig._mc_want_blend = 1.0
		player.animate_rig(dt, director.hero_talking(), voice_for_hero())
	else:
		player.animate_rig(dt)
		player.update_camera(dt)

	if _marker_mesh:
		_marker_mesh.rotate_y(dt * 0.55)
		_marker_mesh.position.y = sin(Time.get_ticks_msec() * 0.001) * 0.06

	if combat:
		# Mirror the world clock into Combat so the ambient night hunt knows when
		# it is dark. Main owns `night`; Combat must not read it off the sun.
		combat.night = night
		combat.update(dt)
		hud.set_health(player.health, Player.HEALTH_MAX)
		# The combat HUD is hidden during a conversation. Left on, the crosshair
		# sat centred on the speaker's chin and the ammo card covered the bottom
		# right of a shot that is supposed to be a cutscene — measured on m13's
		# opening frame, where the reticle landed on the listener's mouth. A scene
		# is not a place to be shooting; Combat.update() already refuses to fire.
		hud.set_combat_visible(not player.dead and player.in_vehicle == null
			and not director.active)

	_check_mission_proximity()
	_input_actions()

	# (Re)compute the block flag AFTER the key handling, not before it. Setting it
	# at the top of _process meant the Z press that opens the map was itself the
	# one frame where the overlay was visible but the flag was still false, so
	# that frame's physics accepted input (reproduced in 5-8 of 8 runs). Godot
	# runs _process before _physics_process, so writing it here is in time.
	player.input_blocked = hud.map_root.visible
	# The dot used to be refreshed only in the non-cutscene branch, so a map
	# opened mid-scene froze at the pre-scene position.
	if player.input_blocked:
		hud.refresh_map(player.global_position)

	_pace_resolution(dt)


## Hold a frame budget by walking a quality ladder, cheapest visual loss first.
##
## Steered by an EMA of frame time, not by the instantaneous dt: one frame that
## took 200 ms because a house streamed in would otherwise yank the whole image
## soft and then pump it back. The EMA makes the controller react to a sustained
## regime and ignore individual spikes.
##
## Deliberately asymmetric. It drops fast (one step per cooldown, all the way to
## the floor if it has to) because a late drop is a visible stutter, and it climbs
## back only after a full second of real headroom because an early climb is a
## visible shimmer. The cheap direction to be eager in is down.
## Set by the capture tools: hold the quality tier and render scale still.
##
## The controller is right for play — it trades resolution for frame time — but it
## is wrong for a recording, where the same trade is a visible step in sharpness
## and shadow quality halfway through the clip. Worse, the capture probe's own
## per-frame readback is part of what the controller measures, so recording makes
## the picture degrade because it is being recorded. Measured: a re-capture after
## an unrelated change came out with the town one quality tier darker and the
## frame rate down from 17 to 9 fps, purely from this loop reacting to the
## readback cost.
var lock_quality := false


## Freeze the picture at an explicit (scale, tier) instead of at "wherever the
## controller happened to be". Locking at full quality is not usable for capture:
## the controller had been converging to about 0.6 scale / tier 1 on this hardware,
## and pinning it at 1.0 dropped the take to 7.7 fps — too slow to sample a mouth,
## which is the whole point of the recording.
func freeze_quality(scale: float, tier: int) -> void:
	lock_quality = true
	_res_scale = clampf(scale, RES_SCALE_MIN, RES_SCALE_MAX)
	_quality_tier = clampi(tier, 0, QUALITY_MAX_TIER)
	_apply_quality_tier()


func _pace_resolution(dt: float) -> void:
	if lock_quality:
		return
	if dt <= 0.0 or dt > 0.5:
		# A paused/loaded frame is not evidence about rendering cost.
		return
	_res_cooldown = maxf(0.0, _res_cooldown - dt)
	# ~0.5 s time constant, so the controller cannot chase a single hitch.
	var k := 1.0 - exp(-dt / 0.5)
	_res_ema += (dt * 1000.0 - _res_ema) * k
	_res_samples += 1
	# Give the pipeline a moment to settle before reacting at all.
	if _res_samples < 20 or _res_cooldown > 0.0:
		return

	var over := _res_ema > RES_BUDGET_MS * 1.15
	var under := _res_ema < RES_BUDGET_MS * 0.80

	if over:
		_res_headroom = 0.0
		# Resolution first, because it is the biggest lever by a wide margin
		# (-45.6 ms to the floor against -29.1 ms for SSAO). Only at the floor does
		# quality start to go.
		if _res_scale > RES_SCALE_MIN + 0.001:
			_res_scale = maxf(RES_SCALE_MIN, _res_scale - RES_STEP)
			_apply_quality_tier()
		elif _quality_tier < QUALITY_MAX_TIER:
			_quality_tier += 1
			_apply_quality_tier()
		else:
			# Nothing left to give. Stop steering; the frame is as fast as this
			# hardware allows and further changes would only look worse.
			return
		_res_cooldown = RES_COOLDOWN
	elif under:
		# Climb back in the reverse order: restore quality (SSAO, then the second
		# shadow split) while the resolution is still low, because a restored
		# effect is far more visible than a slightly sharper edge.
		_res_headroom += dt
		# Require one sustained second of headroom. A single cheap frame is noise,
		# and climbing on noise is what makes a controller visibly pump.
		if _res_headroom < 1.0:
			return
		_res_headroom = 0.0
		if _quality_tier > 0:
			_quality_tier -= 1
			_apply_quality_tier()
		elif _res_scale < RES_SCALE_MAX - 0.001:
			_res_scale = minf(RES_SCALE_MAX, _res_scale + RES_STEP * 0.5)
			_apply_quality_tier()
		else:
			return
		_res_cooldown = RES_COOLDOWN


## Apply the current degradation tier to the environment and the sun.
##
## Written as an absolute function of _quality_tier, never as a toggle, so going
## up and down the ladder always lands on exactly the same state. A toggle-based
## version drifts: a hitch during a climb-back leaves an effect off permanently
## and nothing ever turns it on again.
func _apply_quality_tier() -> void:
	if env_node and env_node.environment:
		var env := env_node.environment
		# Tier 1: SSAO. Measured -29.1 ms, the largest post cost, and it is the one
		# whose absence reads least: the town keeps its geometry, its shadows and
		# its colours, and only loses the darkening where a wall meets the ground.
		env.ssao_enabled = _quality_tier < 1
		# SSIL and fog are left ALONE at every tier. Measured, they cost -0.0 and
		# +0.2 ms — disabling them changes the look for no measurable gain, so a
		# ladder that dropped them would be spending looks to buy nothing.
		env.ssil_enabled = true
		env.fog_enabled = true
	if sun:
		# Tier 2: drop from two PSSM shadow splits to one (-4.0 ms).
		#
		# The obvious lever, `directional_shadow_size`, is a PROJECT setting in this
		# build (`rendering/lights_and_shadows/directional_shadow/size`), not a
		# DirectionalLight3D property — assigning it errors, which is how this was
		# found. The split count can be changed per-frame, and it is two shadow
		# passes instead of one.
		sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL \
			if _quality_tier >= 2 else DirectionalLight3D.SHADOW_PARALLEL_2_SPLITS
		# At tier 2 also pull the cascade in. Measured at the ladder floor
		# (probe_shadow_cost.gd): 160 m costs 63.7 ms, 90 m costs 62.5, 50 m costs
		# 57.0, shadows off costs 51.4. So 50 m buys 6.7 ms and keeps every shadow
		# the player can actually see from a street-level camera — only the far
		# treeline loses its cast shadow, and at 0.45 render scale that is not
		# readable anyway.
		sun.directional_shadow_max_distance = 50.0 if _quality_tier >= 2 else 160.0
	get_tree().root.scaling_3d_scale = _res_scale


func voice_for_hero() -> String:
	# The hero gesturing must track HIS OWN line, not just his casting: he used to
	# make the same style through every conversation no matter what he said. The
	# same rule the listeners use applies here, with the casting style as fallback.
	if director != null and director.hero_talking():
		var line := director.current_line_text()
		if line != "":
			return Director.gesture_for(director.current_line_who(), line)
	match hero_key:
		"hopper": return "command"
		"eleven": return "small"
	return "explain"


func _input_actions() -> void:
	if Input.is_action_just_pressed("map"):
		hud.toggle_map()
		hud.refresh_map(player.global_position)
		# Apply the new state to this very frame. _process recomputes it after
		# this function returns, so normally it is already right, but this also
		# covers a toggle from anywhere else.
		player.input_blocked = hud.map_root.visible
	# While the map is up the player must not get into a car, swap hero, or start
	# a conversation behind the overlay: the map dims the whole screen, so none of
	# those actions would be visible.
	var map_up: bool = hud.map_root.visible
	if Input.is_action_just_pressed("swap_hero") and not director.active:
		if player.in_vehicle:
			hud.flash("下车后才能换人", 1.6)
		elif not map_up:
			_cycle_hero()
	if Input.is_action_just_pressed("enter_vehicle") and not director.active and not map_up:
		_toggle_vehicle()
	if Input.is_action_just_pressed("toggle_night"):
		_toggle_night()


## F looks at the nearest parked car inside 4 m: gets in, or gets out if driving.
func _toggle_vehicle() -> void:
	if player.in_vehicle:
		var v := player.in_vehicle
		v.exit()
		if player.rig:
			player.rig.visible = true
			# vehicle.exit() faces the hero along the car's heading, which can be
			# 90 degrees to the lens: the first visible frame showed his shoulder
			# and the idle turn (TURN=12) needed 8 frames to swing him round. Face
			# him away from the camera on the frame he appears instead.
			player.rig.rotation.y = player.yaw + PI
		# Do NOT snap here: update_camera(1.0) lerps its whole arm in one frame,
		# which hard-cut the view 5.4-5.9 m and read as a teleport. Let the
		# per-frame update_camera(dt) in _process glide it back.
		hud.flash("下车")
		return
	_nearest_car = null
	var best := 4.2
	for v in vehicles:
		if v.is_driven():
			continue
		var d := v.global_position.distance_to(player.global_position)
		if d < best:
			best = d
			_nearest_car = v
	if _nearest_car == null:
		hud.flash("附近没有车", 1.4)
		return
	_nearest_car.enter(player)
	# The body is inside the cabin; showing it would poke through the roof.
	if player.rig:
		player.rig.visible = false
	hud.flash("F 下车 · WASD 驾驶")


func _toggle_night() -> void:
	night = not night
	var env: Environment = env_node.environment
	if night:
		# Moonlight, not blackout. At 0.22 sun and 0.30 ambient the frame was a
		# silhouette: the brick facade, the road and the pavement all fell under
		# 0.06 luminance and the town disappeared. 0.42 / 0.42 keeps it clearly
		# night while still letting surfaces read.
		sun.light_energy = 0.55
		sun.light_color = Color(0.66, 0.74, 1.0)
		sun.rotation_degrees = Vector3(-24, 130, 0)
		# Measured: at 0.42/0.62 with exposure 1.45, 34.6% of the frame was under
		# 0.05 luminance - a black hole with a lit sky. Sky-only ambient is the
		# problem: at night the sky is itself dark, so it lights nothing. A fixed
		# ambient colour stands in for the town's own spill (street lamps, lit
		# windows), which is what makes a night scene readable.
		env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
		env.ambient_light_color = Color(0.52, 0.60, 0.82)
		env.ambient_light_energy = 1.15
		# Night is a low-light scene, so the tone mapper needs the exposure a
		# camera would open up for it. Without this the 0.42/0.62 pair still
		# renders at 0.05 luminance: 1.45 puts the frame around 0.15 while
		# leaving the moonlit sky clearly above the town.
		env.tonemap_exposure = 1.45
		env.fog_light_color = Color(0.13, 0.16, 0.24)
		env.fog_density = 0.0032
		var sky := env.sky.sky_material as ProceduralSkyMaterial
		if sky:
			sky.sky_top_color = Color(0.03, 0.05, 0.11)
			sky.sky_horizon_color = Color(0.10, 0.13, 0.20)
			sky.ground_bottom_color = Color(0.02, 0.03, 0.04)
			sky.ground_horizon_color = Color(0.08, 0.10, 0.14)
			# The night sky was also being drawn at the daytime energy, which is
			# why the clouds stayed bright grey over a black town. 0.35 was not
			# enough: measured on the rendered frame the sky still read 0.53 mean
			# luminance against 0.17 ground and 0.15 walls — a bright ceiling over
			# a dark town, which is the opposite of night. sky_cover is composited
			# ON TOP of the gradient, so the cloud sheet has to be dimmed too or a
			# fully-covered sky stays grey no matter what the base colours say.
			sky.sky_energy_multiplier = 0.22
			if sky.sky_cover != null:
				sky.sky_cover_modulate = Color(0.16, 0.19, 0.28, 1.0)
		hud.flash("夜")
	else:
		# These MUST mirror _setup_environment. They had drifted: the night switch
		# restored 1.55 / 1.05 while the daylight setup had been rebalanced to
		# 1.32 / 0.62, so toggling night twice left the town over-exposed again.
		sun.light_energy = 1.18
		sun.light_color = Color(1.0, 0.96, 0.88)
		sun.rotation_degrees = Vector3(-52, 38, 0)
		env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
		# Must match _setup_environment: this branch is what runs after a night
		# toggle, and it drifted once already (it still restored the old 0.50 when
		# the daylight default had moved). Keep the two in lockstep.
		env.ambient_light_energy = 0.78
		env.tonemap_exposure = 0.66
		env.fog_light_color = Color(0.66, 0.73, 0.77)
		env.fog_density = 0.0016
		env.fog_sky_affect = 0.35
		var sky := env.sky.sky_material as ProceduralSkyMaterial
		if sky:
			sky.sky_top_color = Color(0.26, 0.42, 0.65)
			sky.sky_horizon_color = Color(0.60, 0.70, 0.78)
			sky.ground_bottom_color = Color(0.22, 0.26, 0.20)
			sky.ground_horizon_color = Color(0.46, 0.50, 0.46)
			sky.sky_energy_multiplier = 0.44
			# Restore the daytime cloud brightness too — the night branch dims it.
			if sky.sky_cover != null:
				sky.sky_cover_modulate = Color(0.93, 0.95, 0.98, 1.0)
		hud.flash("白天")


func _check_mission_proximity() -> void:
	# Scenes are played on foot; a car passing a marker should not cut to a
	# conversation through the windscreen.
	if director.active or _season_done or player.in_vehicle:
		return
	if hud.map_root.visible:
		return
	# EVERY unlocked errand is a pickup point, not only the one the HUD names.
	# The brief asks for the story to be split across many places the player can
	# choose between; checking only next_mission() made five visible beacons of
	# which exactly one worked, which is worse than showing none.
	var best: Dictionary = {}
	var best_d := REACH
	for m in story.available():
		var p: Vector3 = story.marker_world(m)
		var d := Vector2(player.global_position.x - p.x, player.global_position.z - p.z).length()
		var id := String(m.get("id", ""))
		# Each marker un-blocks itself: leaving ITS OWN radius is what makes it
		# available again. One shared flag meant walking away from marker A armed
		# marker B as well, and the player could trigger an errand they had never
		# approached — which defeats the point of many separate pickup points.
		if d >= REACH:
			_blocked_ids.erase(id)
			continue
		if _blocked_ids.has(id):
			continue
		if d < best_d:
			best = m
			best_d = d
	if best.is_empty():
		return
	# Require a sightline, not just the radius. With a bare 14 m circle, 64
	# reachable positions put a building between the hero and the marker and
	# started the conversation through a wall, on 9 of the 42 missions.
	if not _sightline(player.global_position + Vector3(0, 1.2, 0),
			story.marker_world(best) + Vector3(0, 1.2, 0)):
		return
	_start_mission(best)


## True when no wall stands between the two points.
##
## A hit right at the start point means the ray began inside (or grazing) the
## hero's own capsule space — that is not a wall between the two, and treating it
## as one blocked every trigger for a hero standing with their back to a house.
func _sightline(from: Vector3, to: Vector3) -> bool:
	var space := get_world_3d().direct_space_state
	if space == null:
		return true
	var q := PhysicsRayQueryParameters3D.create(from, to, 0b0001)
	var hit: Dictionary = space.intersect_ray(q)
	if hit.is_empty():
		return true
	# Only a hit effectively AT the origin is forgiven; anything a wall's width away
	# is a wall standing between the two. See SIGHT_FORGIVE for why 0.45 was wrong.
	var pos: Vector3 = hit["position"]
	return pos.distance_to(from) < SIGHT_FORGIVE


func _start_mission(m: Dictionary) -> void:
	var id := String(m.get("id", ""))
	if _pending == id:
		return
	# Block this marker until the hero walks out of its radius, so a scene that
	# ends with the hero still standing on the spot does not immediately begin
	# again. Doing it per id (not with one global flag) keeps the OTHER unlocked
	# errands pickable, which is the whole point of having several.
	_blocked_ids[id] = true
	_pending = id
	story.active_id = id
	# Close the map: a scene must not play behind an overlay the player left open.
	if hud.map_root.visible:
		hud.toggle_map()
	# The script hands control to a specific hero for some missions; honour that
	# without teleporting, exactly as the browser build did.
	var want := String(m.get("hero", ""))
	if want != "" and want != hero_key:
		_swap_hero(want)
	director.run_scene(m, player.rig)


func _swap_hero(key: String) -> void:
	# A mission plays its scene with `director.rig` pointing at whatever rig was
	# current when it started. Replacing that node mid-scene would leave the
	# director animating a freed object, so a forced cast change waits until the
	# scene is over.
	if director.active:
		_swap_after_scene = key
		return
	var pos := player.global_position
	var yaw := player.rig.rotation.y if player.rig else 0.0
	_spawn_hero(key, pos)
	if player.rig:
		player.rig.rotation.y = yaw
	player.camera.set_meta("locked", false)
	if player.in_vehicle and player.rig:
		player.rig.visible = false
	hud.flash("切换到 " + String(story.heroes.get(key, {}).get("name", key)))


func _cycle_hero() -> void:
	var order: Array = story.hero_order
	if order.is_empty():
		return
	var i := order.find(hero_key)
	_swap_hero(String(order[(i + 1) % order.size()]))


func _on_scene_finished() -> void:
	var id := _pending
	_pending = ""
	if id == "":
		return
	var m := story.by_id(id)
	var finished_season := story.complete(id)
	if finished_season:
		_season_done = true
		hud.flash("第一季完结", 6.0)
	else:
		hud.flash("任务完成：" + String(m.get("title", id)))
	_place_marker()
	_refresh_hud()
	if _swap_after_scene != "":
		var want := _swap_after_scene
		_swap_after_scene = ""
		_swap_hero(want)
