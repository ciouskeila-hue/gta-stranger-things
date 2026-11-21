extends SceneTree
## Photographs the combat systems: a Demogorgon in view, the hero holding each of
## the three guns, and a shot actually landing.
##
## Runs the real main scene in a SubViewport (no window needed) and forces the
## states the normal play loop would take minutes of walking to reach. The save
## is snapshotted and restored, because completing/saving anything writes the
## player's real season file.

const OUT := "res://shots/combat"
const SAVE := "user://season1.json"

var _vp: SubViewport
var _main: Node3D
var _log: FileAccess
var _had_save := false
var _saved := ""


func _initialize() -> void:
	get_root().tree_exiting.connect(_restore_save)
	_had_save = FileAccess.file_exists(SAVE)
	if _had_save:
		_saved = FileAccess.get_file_as_string(SAVE)
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	_log = FileAccess.open(ProjectSettings.globalize_path("res://combat_shot.log"), FileAccess.WRITE)

	_vp = SubViewport.new()
	_vp.size = Vector2i(1280, 720)
	_vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	_vp.own_world_3d = true
	get_root().add_child(_vp)

	var ps: PackedScene = load("res://scenes/main.tscn")
	_main = ps.instantiate()
	_vp.add_child(_main)
	await _frames(70)

	var p: Player = _main.player
	var c: Combat = _main.combat
	_mark("combat node=%s weapon=%s ammo=%d" % [c != null, c.weapon.id, c.weapon.ammo])

	# A clear stretch of road so nothing is between the lens and the creature.
	var here := Vector3(-30.0, 0.2, 36.0)
	p.global_position = here
	p.rig.global_position = here
	p.yaw = 0.0
	p.pitch = -0.05
	await _frames(8)

	# --- the hero holding each gun ---------------------------------------
	for wid in ["revolver", "shotgun", "rifle"]:
		c.weapon.equip(wid)
		await _frames(24)
		await _shot("weapon_" + wid)
		_mark("held %s ammo=%d hold_ok=%s" % [wid, c.weapon.ammo, p.rig.hold_on])

	# --- a creature, from a few metres ------------------------------------
	c.weapon.equip("shotgun")
	var spawn := here + Vector3(0, 1.2, -11.0)
	var e: Enemy = c._spawn_enemy(spawn, 320.0, 1.0, 14.0)
	# Make it open up and face the lens, but hold it in place: this shot is of the
	# model, not of the chase.
	e.aggro = true
	e.set_physics_process(false)
	e.global_position = here + Vector3(0, 0.05, -9.0)
	# The art node is already yawed PI by Enemy._build_art (the glTF faces -Z and
	# every rig faces +Z), so the wrapper must stay at yaw 0. An earlier version
	# added a second PI here and the "flower" shot was actually of the creature's
	# spine — five rotated petals and a segmented back look almost alike in
	# silhouette, which is why it took a frame read to catch.
	e.rotation.y = 0.0
	e._open = 0.0
	await _frames(30)
	_mark("enemy pos=%s dist=%.1f hp=%.0f" % [e.global_position,
		e.distance_to_player(), e.health])
	p.yaw = 0.0
	p.pitch = -0.02
	await _frames(20)
	await _shot("enemy_stand")

	# Closer, petals open, so the flower is legible in game lighting.
	e.global_position = here + Vector3(0.4, 0.05, -5.2)
	e._open = 0.85
	await _frames(26)
	await _shot("enemy_close")
	_mark("close dist=%.1f open=%.2f" % [e.distance_to_player(), e._open])

	# --- fire for real ----------------------------------------------------
	var before := e.health
	await _frames(4)
	c.try_fire()
	await _frames(2)
	await _shot("fire_flash")
	await _frames(24)
	_mark("fired: enemy hp %.0f -> %.0f, ammo mag=%d res=%d" % [before, e.health,
		c.weapon.ammo, c.weapon.reserve])

	# --- kill it, check the death animation and the corpse ---------------
	for i in 12:
		c.try_fire()
		await _frames(14)
		if e.health <= 0.0:
			break
	await _frames(10)
	await _shot("enemy_death")
	_mark("after kill: hp=%.0f state=%s in_combat=%d" % [e.health, e.state,
		c.enemies.size()])

	# --- damage to the hero, and the health bar ---------------------------
	p.take_damage(45.0, here + Vector3(2, 0, 0))
	await _frames(20)
	hud_check(_main.hud, p)
	await _shot("hurt")

	# --- night, so the throat glow reads ---------------------------------
	_main._toggle_night()
	await _frames(14)
	await _shot("night")

	_mark("done")
	_restore_save()
	quit()


func hud_check(h: Hud, p: Player) -> void:
	_mark("health=%.0f bar_x=%.0f ammo_text=%s" % [p.health, h._hp_bar.size.x,
		h.ammo_label.text])


func _restore_save() -> void:
	var main := ProjectSettings.globalize_path(SAVE)
	if _had_save:
		var f := FileAccess.open(SAVE, FileAccess.WRITE)
		if f:
			f.store_string(_saved)
			f.close()
	elif FileAccess.file_exists(main):
		DirAccess.remove_absolute(main)
	for suffix in [".bak", ".tmp"]:
		var q := ProjectSettings.globalize_path(SAVE + suffix)
		if FileAccess.file_exists(q):
			DirAccess.remove_absolute(q)


func _frames(n: int) -> void:
	for i in n:
		await process_frame


func _shot(tag: String) -> void:
	for i in 3:
		await process_frame
	await RenderingServer.frame_post_draw
	var img := _vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(tag + ".png")))
		_mark("shot " + tag)
	else:
		_mark("shot FAILED " + tag)


func _mark(s: String) -> void:
	print(s)
	if _log:
		_log.store_line(s)
		_log.flush()