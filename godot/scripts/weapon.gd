class_name Weapon
extends Node3D
## A firearm the hero holds, drawn and fired.
##
## The gun is NOT parented to a hand bone. Every rig in this game is animated by
## writing global pose overrides from procedural IK, and the hand bones have no
## consistent roll between the reconstructions and the crowd scans — a gun
## attached to `hand_r` would point in a different direction on each hero. So the
## weapon lives in the RIG's space, aimed by the camera's yaw and pitch, and the
## hands are driven TO it: Rig.hold_l / Rig.hold_r are the two grip points this
## node publishes each frame.
##
## Art convention: tools/build_guns.py models every gun pointing along Blender
## +Y with the origin at the trigger. export_yup turns +Y into Godot -Z, so the
## model is yawed 180 deg once on load and then points along +Z — the same
## forward axis the rig faces along.

## Period-correct 1983 Indiana: a service revolver, a pump shotgun, and a
## scoped bolt rifle. The show never has anyone carrying a modern carbine.
const DEFS := {
	"revolver": {
		"name": "点三八左轮",
		"art": "res://assets/weapons/revolver.glb",
		"damage": 42.0, "pellets": 1, "magazine": 6, "reserve": 36,
		"rpm": 165.0, "spread": 0.010, "recoil": 3.1, "auto": false,
		"barrel": 0.26, "foregrip": -1.0, "range": 90.0,
		"grip": Vector3(0.0, -0.02, 0.0), "scale": 1.0,
	},
	"shotgun": {
		"name": "泵动霰弹枪",
		"art": "res://assets/weapons/shotgun.glb",
		"damage": 13.0, "pellets": 8, "magazine": 5, "reserve": 25,
		"rpm": 78.0, "spread": 0.055, "recoil": 6.4, "auto": false,
		"barrel": 0.72, "foregrip": 0.40, "range": 45.0,
		# How far the buttplate reaches BEHIND the model origin, measured from the
		# glb (`probe_gun_bounds`). The origin sits at the receiver, so a carry
		# that places the origin in the shoulder pocket puts the stock through the
		# hero's back; the solver places the BUTT instead and steps forward by this.
		"stock": 0.343,
		"grip": Vector3(0.0, -0.02, -0.05), "scale": 1.0,
	},
	"rifle": {
		"name": "栓动步枪",
		"art": "res://assets/weapons/rifle.glb",
		"damage": 78.0, "pellets": 1, "magazine": 5, "reserve": 20,
		"rpm": 48.0, "spread": 0.004, "recoil": 7.0, "auto": false,
		"barrel": 0.68, "foregrip": 0.34, "range": 180.0,
		"stock": 0.332,
		"grip": Vector3(0.0, -0.02, -0.06), "scale": 1.0,
	},
}
const ORDER := ["revolver", "shotgun", "rifle"]
## Shoulder-to-grip fallback for a rig that reports no arm geometry.
const LEGACY_REACH := 0.42
## Degrees the long guns are yawed inboard across the chest. See `place()`.
const HOLD_INBOARD := 26.0

var id := "revolver"
var def: Dictionary = {}
var model: Node3D
var ammo := 0
var reserve := 0
var reloading := false
var _cooldown := 0.0
var _reload_left := 0.0
var _kick := 0.0
var _flash: MeshInstance3D
var _flash_light: OmniLight3D
var _flash_time := 0.0

## Grip points in rig-local space, published every frame for the hands to follow.
var grip_point := Vector3.ZERO
var fore_point := Vector3.ZERO
## Inward offsets from those two points to the gun's NEAR SURFACE, in rig space.
##
## The published points sit on the BORE — the centre line. A palm placed there is
## buried in the wood, and one constant cannot fix it: `probe_grip_dir.gd`
## measured the nearest triangle from each grip point and they point in nearly
## opposite directions. Hopper's trigger grip needs the palm pushed 0.029 m UP
## (the guard hangs below the bore), his support grip needs it 0.019 m DOWN onto
## the magazine tube; the rifle's trigger grip needs 0.033 m FORWARD instead.
##
## The per-hand surface offset ended up NOT living here. It was tried as two
## `grip_off` / `fore_off` fields on this object and never wired up; the fix that
## shipped is `Rig.PALM_LIFT` in rig.gd, applied to the support hand only, because
## the two hands need to move in opposite directions and one shared vector could
## not express that. Removed here rather than left as a field nothing reads.
var muzzle_point := Vector3.ZERO
var aim_dir := Vector3.FORWARD
var visible_gun := true
## Right mouse held: the gun comes up to the eye line and the hero's own yaw
## snaps to the camera. Set by Combat each frame.
var aiming := false
var _aim_blend := 0.0
var _tick_dt := 0.016
## This frame's carry solve: whether one succeeded, and how far along the gun the
## left hand was placed by it. Cleared every frame so a failed solve falls back to
## the generic fore-end search rather than reusing last frame's numbers.
var _carry_solved := false
var _carry_fore := 0.0


func _ready() -> void:
	_flash = MeshInstance3D.new()
	var sm := SphereMesh.new()
	sm.radius = 0.055
	sm.height = 0.11
	_flash.mesh = sm
	var fm := StandardMaterial3D.new()
	fm.albedo_color = Color(1.0, 0.86, 0.52, 0.9)
	fm.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	fm.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	fm.blend_mode = BaseMaterial3D.BLEND_MODE_ADD
	_flash.material_override = fm
	_flash.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	_flash.visible = false
	add_child(_flash)
	_flash_light = OmniLight3D.new()
	_flash_light.light_color = Color(1.0, 0.82, 0.45)
	_flash_light.light_energy = 0.0
	_flash_light.omni_range = 7.0
	_flash_light.shadow_enabled = false
	add_child(_flash_light)


func equip(weapon_id: String) -> void:
	# Switching keeps whatever is left in each gun: the reserve pool below is the
	# player's, not the weapon's, and re-equipping must not refill anything.
	if not DEFS.has(weapon_id):
		weapon_id = "revolver"
	id = weapon_id
	def = DEFS[id]
	if model:
		model.queue_free()
		model = null
	var ps := load(String(def["art"])) as PackedScene
	if ps:
		model = ps.instantiate() as Node3D
		# See the header: expat yup turns Blender +Y into Godot -Z.
		model.rotation.y = PI
		model.scale = Vector3.ONE * float(def.get("scale", 1.0))
		add_child(model)
	if ammo <= 0 and reserve <= 0:
		ammo = int(def["magazine"])
		reserve = int(def["reserve"])


## Put the gun where it belongs for this frame.
##
## `rig` is the hero's Rig node. The gun is NOT parented to it (a hero swap frees
## that node), so its world transform is built from the rig's own basis; the
## grip points published for the hands are in the RIG-LOCAL frame, because that
## is the space the rig's IK solves in.
func place(rig: Node3D, chest: float, pitch: float, scale: float) -> void:
	var s := scale
	# The hero's RIGHT hand is at local -X: a rig faces +Z, so right = forward x up
	# = -X. The first version put the grip at +X and the gun sat on the hero's left,
	# which is exactly where the over-the-shoulder camera cannot see it: the shot
	# showed a hero with both arms hanging and no gun anywhere in frame, while the
	# probe said the gun was on screen at (692, 409) — behind his own torso.
	# The grip is measured OUT from the shoulder rather than from the body centre,
	# because how far out the arm can hold the gun is a fact about that arm. The
	# first version hard-coded (-0.135, chest-0.075, 0.235) in rig space: on Mike
	# that point is 0.36 m from his shoulder and his arm is 0.246 m long, so the IK
	# straightened his elbow, the hand stopped 0.11 m short, and the gun sat inside
	# his own chest silhouette — invisible from the over-the-shoulder camera. On a
	# 1.8 m adult the same offset is reachable, which is why it was never caught.
	var geo: Variant = rig.get("arm_geo") if rig else null
	var shoulder := Vector3(-0.135 * s, chest - 0.075 * s, 0.235 * s)
	var reach := LEGACY_REACH * s
	var left_geo: Dictionary = {}
	if geo is Dictionary:
		var g: Dictionary = (geo as Dictionary).get("r", {})
		if not g.is_empty():
			shoulder = g["root"]
			reach = float(g["len"]) * 0.94
		left_geo = (geo as Dictionary).get("l", {})

	var long_gun := float(def.get("foregrip", -1.0)) > 0.0
	# A right-handed hip/chest carry puts the muzzle forward and swings the grip
	# OUT to the hero's right (-X) so the weapon clears the torso and projects
	# past the shoulder in the camera's frame. Pulling straight along the
	# shoulder->grip line instead was tried and buried the whole gun back inside
	# the body on short-armed heroes.
	#
	# The gun is carried HIGH — at or just under the shoulder joint, not at chest
	# height. The first version dropped it 10% of the arm length below the
	# shoulder, which on Mike's 0.246 m arm put the muzzle down by his belt: from
	# the follow camera the gun read as a stick poking out of his hip.
	# Measured against the in-game over-the-shoulder frame: the old lift (2% of arm
# length) carried the long guns at belt height with the stock INSIDE the chest,
# so a pump shotgun rendered as a stick across the waist with one end buried in
# the hero. A long gun is carried at the shoulder with the stock against the
# armpit — so it lifts to just under the shoulder joint and sits further FORWARD
# (out of the torso) rather than out to the side.
	# A long gun is carried with the stock in the shoulder POCKET — below the
	# shoulder joint, not above it — and only just outside the chest, because the
	# left hand has to come across and take the fore-end. Measured before this
	# change: base sat at (-0.324, 1.655, 0.443) on Hopper, i.e. 0.155 m ABOVE his
	# shoulder and 0.155 m out to his right; his left shoulder is 0.335 m to the
	# left of the right one, so the gun's axis passed 0.514 m from the left
	# shoulder and his whole left arm is 0.481 m. The left hand could never reach
	# any long gun on any character — the fore point was published as ZERO for
	# revolver, shotgun and rifle on all four rigs, which is why every long gun
	# has been carried one-handed.
	# The carry distance is a share of the arm, so a kid does not end up with the
	# gun pinned to his sternum: at 0.42 of his 0.329 m arm the grip sat 0.134 m
	# from his shoulder, i.e. inside his own hoodie. Human arms scale with the
	# body, so a fraction of reach is the right unit — 0.72 keeps the trigger hand
	# out at a natural bend on every hero.
	# A long gun's carry is SOLVED from this hero's own arms rather than set by a
	# constant. Three constants were tried and each failed on a different pair of
	# heroes: one put the gun above the shoulder (left hand out of reach on all
	# four rigs), one pinned it to the sternum on the kid (trigger hand 0.134 m
	# from a 0.329 m shoulder), and one made it two-handed for the adults and
	# still one-handed for Mike. The reach budget differs per character and even
	# per side — hopper's right forearm is 13.9% longer than his left — so it is
	# measured, not assumed.
	var carry_yaw := HOLD_INBOARD
	var base := shoulder + Vector3(-0.34 * reach, 0.02 * reach, 0.74 * reach)
	_carry_solved = false
	_carry_fore = 0.0
	if long_gun and not left_geo.is_empty():
		var solved := _solve_carry(shoulder, reach, left_geo["root"] as Vector3,
			float(left_geo["len"]), float(def["foregrip"]) * s,
			float(def.get("stock", 0.33)) * s)
		if not solved.is_empty():
			base = solved["base"]
			carry_yaw = float(solved["yaw"])
			_carry_fore = float(solved["fore"])
			_carry_solved = true
		else:
			base = shoulder + Vector3(-0.10 * reach, 0.02 * reach, 0.62 * reach)
	# The x clamp exists to stop the gun drifting out past the right hip, but its
	# upper bound must not fight the solver. `_solve_carry` deliberately places a
	# two-handed gun BETWEEN the shoulders, because a left arm cannot cross a
	# 0.33 m shoulder gap and still reach the fore-end. Measured: the solver chose
	# x = +0.04 for hopper and the old clamp of -0.09 then shoved the gun 13 cm
	# back to his right, which put the pump 0.18 m beyond his left hand and made
	# every two-handed solve pointless — the gun came out angled 26 degrees with
	# the left arm reaching at nothing.
	base.x = clampf(base.x, -0.44 * s - 0.20, 0.26 * s)
	var d := (base - shoulder).length()
	if d > reach * 0.98:
		base = shoulder + (base - shoulder) * (reach * 0.98 / maxf(d, 0.001))

	# Right mouse brings the gun up into the sight line, centred under the eye.
	# Without this the only firing pose was the hip carry, so the crosshair and
	# the muzzle pointed at two different places and a shot from the reticle hit
	# where the gun was not aimed.
	_aim_blend = lerpf(_aim_blend, 1.0 if aiming else 0.0, Humanoid.ease_w(_tick_dt, 12.0))
	if _aim_blend > 0.002:
		var ads := Vector3(-0.085 * s, chest + 0.045 * s - shoulder.y, 0.300 * s)
		# A long gun cannot come all the way to the centre line on a short arm, so
		# the ADS point is pulled back into reach the same way the carry point is.
		var ads_d := (shoulder + ads - shoulder).length()
		if ads_d > reach * 0.96:
			ads = ads * (reach * 0.96 / maxf(ads_d, 0.001))
		base = base.lerp(shoulder + ads, _aim_blend)

	# A two-handed carry angles the gun slightly INBOARD — the muzzle drifts
	# toward the body's centre line, which swings the fore-end back toward the
	# left hand. This is how a pump shotgun is actually shouldered: the stock is
	# in the right pocket and the barrel crosses toward the target, it is not
	# held parallel to the ribs.
	#
	# Measured: with the gun parallel and 0.40 m ahead of the right shoulder, the
	# fore-end on Hopper sat 0.514 m from his left shoulder against a 0.492 m
	# limit — and that was with a straight-ahead carry, before the extra 0.40 m of
	# fore-end was added. The left hand could never take a long gun.
	#
	# Hits are resolved by a ray from the CAMERA (combat.gd), not from the muzzle,
	# so the visual inboard angle does not move the point of impact.
	var carry := Basis(Vector3.UP, deg_to_rad(carry_yaw))
	# Rotating +Z about X by -pitch raises the muzzle as the camera looks up.
	var aim := carry * Basis(Vector3.RIGHT, -(pitch + _kick * 0.012))
	grip_point = base
	muzzle_point = base + aim * Vector3(0, 0, float(def["barrel"]) * s)
	aim_dir = (aim * Vector3(0, 0, 1)).normalized()
	fore_point = Vector3.ZERO
	# The solver already worked out where along the gun the left hand can sit, and
	# it was solved against THIS frame's base and yaw, so take it. The generic
	# search below is the fallback for the unsolved case (a short-armed rig, or a
	# gun whose fore-end differs from what the solver assumed).
	if _carry_solved and _carry_fore > 0.01:
		fore_point = base + aim * Vector3(0, 0, _carry_fore)
	else:
		var root_l: Vector3 = left_geo["root"] if not left_geo.is_empty() else shoulder
		var ll: float = float(left_geo["len"]) * 0.90 if not left_geo.is_empty() \
			else reach * 0.90
		# Keep the wrist a hand's width short of the point it grabs.
		var slide: float = float(def["foregrip"]) * s
		while slide > 0.06:
			var probe: Vector3 = base + aim * Vector3(0, 0, slide)
			if (probe - root_l).length() <= ll:
				fore_point = probe
				break
			slide -= 0.01
		# Even slid all the way back to the trigger it can be out of reach, on a
		# hero whose left arm is shorter than his right (hopper's forearms differ
		# by 13.9%). Then the left hand stays down: holding the fore-end out of
		# reach would lock the elbow straight and pull the shoulder out of socket.
		#
		# Mike is the one who lands here. His reconstruction is 1.45 m with both
		# arms 0.329 m and no fingers; solving a two-handed carry for him would
		# mean putting the gun against his own chest to shorten the reach, which
		# looks worse than the honest one-handed carry. His model is the asset the
		# user is going to replace last, so this is a limitation of the mesh, not
		# of the animation.
		if fore_point == Vector3.ZERO and (base - root_l).length() <= ll * 0.6:
			fore_point = base
	if rig:
		# The rig's animate() offsets every hand target by the torso's own sway
		# and pelvis drop. The gun has to take that same offset or the hands and
		# the weapon move in different frames — measured, both wrists landed
		# exactly 0.070 m below their grip targets while the gun stayed at rest
		# height, which is why the hands appeared to sit under the barrel.
		var bs: Variant = rig.get("body_shift")
		var held: Vector3 = base
		if bs is Vector3:
			held = base + (bs as Vector3)
		global_transform = Transform3D(rig.global_transform.basis * aim,
			rig.global_transform * held)
	# Scale the art with the hero, so a kid is not holding an adult's shotgun at
	# full length while his hands reach a shortened frame.
	if model:
		model.scale = Vector3.ONE * (s * float(def.get("scale", 1.0)))
	if _flash:
		_flash.position = aim * Vector3(0, 0, float(def["barrel"]) * s + 0.02)
	if _flash_light:
		_flash_light.position = _flash.position


## Find a shoulder-pocket carry that BOTH hands can reach.
##
## Searches a small fan of inboard angles and a small range of pull-back
## distances, and takes the pose closest to a natural shotgun carry that keeps
## the trigger wrist and the fore wrist inside their own arm's reach. Returns {}
## when no pose works, which is the honest answer for a rig whose left arm
## cannot cross far enough — the caller then carries it one-handed rather than
## pretending.
func _solve_carry(shoulder: Vector3, reach: float, left_root: Vector3,
		left_reach: float, fg: float, stock: float) -> Dictionary:
	# A shouldered long gun puts the trigger wrist about 0.7 of arm reach from
	# the shoulder — the elbow is bent near 90 degrees, not folded shut. The
	# first solve wanted 0.55 and the left-hand constraint won every trade, so it
	# produced a gun pinned 0.23 m from the shoulder (44% of a 0.52 m arm) with
	# the elbow crushed. Wanting the natural 0.70 and charging almost nothing for
	# yaw lets the solver spend inboard angle instead of pull-back, which is
	# exactly the trade a real shooter makes.
	var mid := (shoulder + left_root) * 0.5
	# Both wrists have to fall inside their own arm. The gun is therefore placed
	# in the corridor BETWEEN the shoulders, not out at the right one: a
	# two-handed carry holds the weapon across the front of the chest, with the
	# stock tucked into the right pocket and the fore-end out near the left
	# pectoral. Locking the base to the right shoulder's x (which every earlier
	# version did) guarantees the left hand cannot cross the 0.33 m shoulder
	# gap — hopper's left arm is 0.492 m and the gun axis sat 0.39 m to the right
	# of that shoulder before a single centimetre of fore-end was counted.
	#
	# Measured, second pass: with the butt actually in the shoulder pocket the
	# pump sits ~0.45 m forward of the receiver and Hopper's 0.492 m arm cannot
	# reach it at any yaw. So the left hand is allowed two places on the gun —
	# the pump, or the magazine tube just ahead of the receiver, which is where a
	# short-armed shooter actually supports a shotgun.
	#
	# The BUTT belongs tucked against the body, not held out at arm's length in front
	# of the sternum: the chest-centre solve crossed the right elbow in front of the
	# hero's face, and the render showed his own forearm covering his eyes.
	#
	# `probe_gun_bounds` measured the shotgun: the glb's origin sits at the
	# RECEIVER, the stock runs back to z = -0.343, the pump sits at z = +0.30..+0.48
	# and the muzzle ends at z = +0.726. So the receiver is 0.343 m ahead of the
	# butt, and the pump is a further 0.30-0.48 m ahead of that — 0.65-0.82 m in
	# front of the buttplate.
	#
	# These heroes' arms are 0.51-0.55 m. That is the whole geometric fact: with
	# the stock in the shoulder pocket the support hand cannot reach the pump, and
	# a solve that pretends otherwise produces a gun angled 26-34 degrees across
	# the chest with the muzzle pointing at the scenery.
	#
	# So the carry has three free choices and this solve picks among them:
	#   * the butt stays in the right shoulder pocket (a real shouldered carry),
	#   * the bore points along the body's forward axis (what the camera needs),
	#   * the support hand takes the magazine tube just ahead of the receiver.
	# The last one is what a short-armed shooter actually does — a support hand
	# does not have to be on the pump to hold a shotgun.
	# Tuck the butt into the ARMPIT, not the shoulder pocket. Measured: from the
	# shoulder pocket the magazine tube sits 0.62 m from the left shoulder against
	# a 0.47 m support reach, so the shoulder-pocket carry has NO solution on
	# hopper or eleven at any yaw or slide. The armpit is 0.10 m lower and 0.09 m
	# further forward, and that is exactly the difference between no solution and
	# one — it is also how a shorter-armed shooter carries a full-length shotgun.
	var best := {}
	var best_cost := INF
	for dy in [0.0, 0.04, 0.08, 0.12]:
		for dz in [0.0, 0.05, 0.10, 0.15]:
			var pocket := shoulder + Vector3(0.045 * reach,
				-(0.055 + float(dy)) * reach, (-0.045 + float(dz)) * reach)
			for yi in range(0, 26, 2):
				var yaw := deg_to_rad(float(yi))
				var rot := Basis(Vector3.UP, yaw)
				var base := pocket + rot * Vector3(0.0, 0.0, stock)
				var dr := (base - shoulder).length()
				if dr > reach * 0.94:
					continue
				# The support hand may sit anywhere from just ahead of the receiver
				# out to the far end of the pump.
				for si in range(28, 106, 4):
					var slide := fg * 0.01 * float(si)
					if slide < 0.14:
						continue
					var probe: Vector3 = base + rot * Vector3(0, 0, slide)
					# 90% of reach, not 100%: a left arm solved to its last
					# millimetre locks the elbow dead straight, and a straight arm
					# on a fore-end reads as a mannequin.
					if (probe - left_root).length() > left_reach * 0.90:
						continue
					# Prefer a forward bore, an untucked shoulder, and a support
					# hand as far out on the gun as it can reach.
					var cost := pow(float(yi), 2.0) * 0.020 \
						+ pow(1.0 - 0.01 * float(si), 2.0) * 0.22 \
						+ float(dy) * 0.55 + float(dz) * 0.40
					if cost < best_cost:
						best_cost = cost
						best = {"base": base, "yaw": rad_to_deg(yaw), "fore": slide}
	return best


func tick(dt: float) -> void:
	_tick_dt = dt
	_cooldown = maxf(0.0, _cooldown - dt)
	_kick = maxf(0.0, _kick - dt * 26.0)
	if _flash_time > 0.0:
		_flash_time -= dt
		if _flash_time <= 0.0:
			if _flash:
				_flash.visible = false
			if _flash_light:
				_flash_light.light_energy = 0.0
	if reloading:
		_reload_left -= dt
		if _reload_left <= 0.0:
			_finish_reload()


func can_fire() -> bool:
	return not reloading and _cooldown <= 0.0 and ammo > 0


func fire() -> bool:
	if not can_fire():
		if ammo == 0 and not reloading:
			if SoundManager.instance:
				SoundManager.instance.play_empty()
			start_reload()
		return false
	ammo -= 1
	_cooldown = 60.0 / float(def["rpm"])
	_kick = float(def["recoil"])
	if _flash:
		_flash.visible = true
	if _flash_light:
		_flash_light.light_energy = 5.5
	_flash_time = 0.045
	if SoundManager.instance:
		SoundManager.instance.play_gun(id)
	return true


func start_reload() -> bool:
	if reloading or ammo >= int(def["magazine"]) or reserve <= 0:
		return false
	reloading = true
	if SoundManager.instance:
		SoundManager.instance.play_reload()
	# The revolver swings its cylinder out; the shotgun feeds one shell at a
	# time, so it takes longer per round but the same total.
	_reload_left = 1.55 if id == "revolver" else (0.95 + 0.28 * (int(def["magazine"]) - ammo))
	return true


func _finish_reload() -> void:
	reloading = false
	var want := int(def["magazine"]) - ammo
	var take := mini(want, reserve)
	ammo += take
	reserve -= take


func set_shown(on: bool) -> void:
	visible_gun = on
	visible = on


## Camera shake the caller applies to the lens, in degrees.
func kick_degrees() -> float:
	return _kick
