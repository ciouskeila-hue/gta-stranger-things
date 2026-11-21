extends SceneTree
## Is there a gun in the scene when Combat.weapon is set to null?
##
## probe_closeup.gd does `combat.set("weapon", null)` and then renders close-ups
## that show a revolver floating beside the hero. This enumerates every
## MeshInstance3D whose name or path looks like a firearm, reports visibility,
## world position and whether it is under the player, and measures its distance
## from the rig chest — then renders the same 1.5 m hero framing so the numbers
## can be checked against the pixels.
##
##   & $g --path <proj> -s probe_weapon_visible.gd

const OUT := "res://shots/weaponcheck"
const KEYS := ["gun", "weapon", "rifle", "pistol", "shotgun", "revolver"]

var _main: Node3D


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(700, 900)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	_main = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	vp.add_child(_main)
	for i in 40:
		await process_frame

	_main.call("freeze_quality", 0.9, 2)
	_main.set_process(false)
	var hud = _main.get("hud")
	if hud != null:
		hud.visible = false

	var combat = _main.get("combat")
	var player = _main.get("player")
	var rig: Node3D = player.rig if player != null else null
	var w: Node3D = combat.get("weapon") if combat != null else null

	print("=== BEFORE null: combat.weapon=%s  player=%s  rig=%s" % [
		str(combat.get("weapon")), str(player != null), str(rig != null)])
	if combat != null:
		combat.set("weapon", null)
		# `Main` is stopped (`set_process(false)`), so `Combat.update` never runs and
		# the null path that retires the node never fires. Call it the way the real
		# game would, so this measures the FIX and not the probe's own shortcut.
		combat.call("update", 1.0 / 60.0)
	print("=== AFTER null: combat.weapon=%s" % str(combat.get("weapon")))
	if w != null:
		print("=== retire check: weapon.visible=%s  rig.hold_on=%s  hold_r=%s" % [
			str(w.visible), str(rig.get("hold_on") if rig != null else "?"),
			str(rig.get("hold_r") if rig != null else "?")])

	# Let a frame pass so anything that reacts to the null has a chance to.
	await process_frame
	await process_frame

	var chest := Vector3.ZERO
	if rig != null:
		chest = rig.call("chest_position")

	var tree := get_root()
	var found := 0
	var scan := tree.find_children("*", "Node3D", true, false)
	for n in scan:
		var n3 := n as Node3D
		var p: String = String(n3.get_path())
		var lower := p.to_lower()
		var hit := false
		for k in KEYS:
			if lower.contains(k):
				hit = true
				break
		if not hit:
			continue
		var under_player: bool = false
		if player != null and n3 != null:
			under_player = bool(player.is_ancestor_of(n3))
		var gl: Vector3 = n3.global_position
		var dc := gl.distance_to(chest) if rig != null else -1.0
		var note := ""
		var owner_id := ""
		if n3.owner != null:
			owner_id = String(n3.owner.name)
		print("[NODE3D] %s | cls=%s owner=%s visible=%s global=%s under_player=%s dist_to_chest=%.3f children=%d" % [
			p, n3.get_class(), owner_id, str(n3.visible), str(gl), str(under_player),
			dc, n3.get_child_count()])
		found += 1
		_recurse(vp, n3, chest, rig, player, p)

	# Meshes under a Weapon node may carry generic names, so also walk for
	# MeshInstance3D directly, independent of naming.
	print("--- mesh instances whose ANCESTOR path contains a firearm keyword ---")
	var meshes := tree.find_children("*", "MeshInstance3D", true, false)
	for m in meshes:
		var mi := m as MeshInstance3D
		var mp := String(mi.get_path())
		var low := mp.to_lower()
		var a_hit := false
		for k in KEYS:
			if low.contains(k):
				a_hit = true
				break
		if not a_hit:
			continue
		var is_vis := mi.is_visible_in_tree()
		if a_hit and not found > 0:
			found += 1
		print("[MESH] %s | visible=%s in_tree=%s global=%s dist_to_chest=%.3f" % [
			mp, str(mi.visible), str(is_vis), str(mi.global_position),
			(mi.global_position.distance_to(chest) if rig != null else -1.0)])

	print("=== total firearm-keyword nodes reported: %d" % found)
	if w != null:
		print("--- weapon node survives the null: in_tree=%s parent=%s rig.hold_on=%s" % [
			str(w.is_inside_tree()), str(w.get_parent()), str(rig.get("hold_on"))])
		# Is it FROZEN? If Combat.update() bailed at `if weapon == null`, nothing
		# calls place() any more, so the node keeps the transform of the last frame
		# before the null while the rig keeps animating underneath it.
		if rig != null:
			var before: Transform3D = w.global_transform
			var chest0: Vector3 = rig.call("chest_position")
			for i in 30:
				rig.call("animate", 1.0 / 60.0, 0.9, false, "")
			await process_frame
			var after_pos: Vector3 = w.global_position
			var chest1: Vector3 = rig.call("chest_position")
			print("--- frozen check: weapon moved %.6f m while rig chest moved %.6f m" % [
				before.origin.distance_to(after_pos), chest0.distance_to(chest1)])
			print("--- hand targets: hold_r=%s hold_l=%s  rig.hold_on=%s" % [
				str(rig.get("hold_r")), str(rig.get("hold_l")), str(rig.get("hold_on"))])

	# --- render the 1.5 m hero framing -----------------------------------
	if rig != null:
		var feet: Vector3 = rig.global_position
		var fwd: Vector3 = rig.skel.global_transform.basis.z
		fwd.y = 0.0
		fwd = fwd.normalized()
		var right := Vector3.UP.cross(fwd).normalized()
		var cam: Camera3D = _main.get("camera") as Camera3D
		cam.set_meta("locked", true)
		cam.near = 0.01
		cam.fov = 42.0
		for spot in [["front", fwd], ["right", -right], ["left", right]]:
			var dirv: Vector3 = spot[1]
			cam.global_position = feet + dirv * 1.5 + Vector3(0, 1.15, 0)
			cam.look_at(feet + Vector3(0, 1.10, 0), Vector3.UP)
			await _shot(vp, "hero_1p5_%s" % String(spot[0]))
		# CONTROL: the same framing with the gun actually hidden. If these differ
		# from the shots above, the floating object is the weapon node and
		# `set_shown(false)` is the fix; if they are identical, it is something else.
		if w != null and w.has_method("set_shown"):
			w.call("set_shown", false)
			print("--- control: set_shown(false) called, weapon.visible=%s" % str(w.visible))
			for i in 4:
				await process_frame
			for spot in [["front", fwd], ["right", -right], ["left", right]]:
				var dirv2: Vector3 = spot[1]
				cam.global_position = feet + dirv2 * 1.5 + Vector3(0, 1.15, 0)
				cam.look_at(feet + Vector3(0, 1.10, 0), Vector3.UP)
				await _shot(vp, "control_hidden_%s" % String(spot[0]))
	print("  done")


func _recurse(vp: SubViewport, n3: Node3D, chest: Vector3, rig: Node3D,
		player, prefix: String) -> void:
	for c in n3.get_children():
		if c is MeshInstance3D:
			var mi := c as MeshInstance3D
			var mp := String(mi.get_path())
			var up: bool = false
			if player != null:
				up = bool(player.is_ancestor_of(mi))
			print("    [child-mesh] %s | visible=%s in_tree=%s global=%s dist_to_chest=%.3f under_player=%s" % [
				mp, str(mi.visible), str(mi.is_visible_in_tree()), str(mi.global_position),
				(mi.global_position.distance_to(chest) if rig != null else -1.0), str(up)])
		if c is Node3D:
			_recurse(vp, c as Node3D, chest, rig, player, prefix)


func _shot(vp: SubViewport, name_: String) -> void:
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	await RenderingServer.frame_post_draw
	var img: Image = vp.get_texture().get_image()
	if img:
		img.save_png(ProjectSettings.globalize_path(OUT.path_join(name_ + ".png")))