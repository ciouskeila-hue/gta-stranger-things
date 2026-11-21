extends SceneTree
## Is the tear the WEIGHTS or the POSE?
##
## Same edge-stretch metric measured in three states, with only the state changing:
##   idle      — standing, no weapon, no gesture
##   gesture   — mid-explanation, no weapon
##   hold      — the weapon grip the game actually runs every frame
##
## A tear present at idle is a weight bug. A tear that only appears once the arm
## travels is a pose the mesh was never built to take, and the remedy is different:
## constrain the pose, or re-weight the limb that moves.
##
## Driven through Main._process rather than by calling rig.animate() directly:
## the weapon hold is imposed by Combat.update() every frame, so a probe that only
## calls animate() measures a pose the game never renders, and a probe that calls
## animate() and then lets Combat.update() run measures the hold no matter what it
## asked for. Main is taken out of the scene tree's own process loop and stepped
## by hand, so each state is exactly what the game would show.
##
##   & $g --path <proj> -s probe_tear_states.gd

const IDS := ["mike", "hopper", "eleven", "carla"]
const DT := 1.0 / 60.0
## An edge counts as visibly torn only when it opens a gap this wide. See the
## scoring loop: ratio alone flags the mouth on every frame it opens.
const TEAR_ABS := 0.02

var _main: Node3D


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	_main = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	get_root().add_child(_main)
	for i in 40:
		await process_frame
	_main.call("freeze_quality", 0.5, 2)
	# Hand-stepped from here on, or the engine's own _process runs Combat.update()
	# between the probe's writes and its measurement.
	_main.set_process(false)
	_main.set_physics_process(false)
	var combat = _main.get("combat")
	# Held for the whole run. Stepping _process() while Combat is live re-equips
	# the hero through _swap_hero -> set_hero, so a probe that nulls the weapon to
	# measure the no-weapon states finds it armed again one frame later.
	if combat != null:
		combat.set_meta("saved_weapon", combat.get("weapon"))
		combat.set("weapon", null)
	for id in IDS:
		if String(_main.player.rig.rig_id) != id:
			_main.call("_swap_hero", id)
			for i in 10:
				await process_frame
		if combat != null:
			combat.set("weapon", null)
		var rig: Node3D = _main.player.rig
		# --- idle, weapon refused ---
		_no_hold(rig)
		rig.call("stop_mocap")
		_steps(90, false)
		_report(id, rig, "idle/no-weapon")
		# --- gesture, still no weapon ---
		rig.call("play_gesture", "explain")
		_steps(60, true)
		_report(id, rig, "gesture/no-weapon")
		# --- the real game state ---
		if combat != null:
			combat.set("weapon", combat.get_meta("saved_weapon"))
		for i in 70:
			_main.call("_process", DT)
			await process_frame
		_report(id, rig, "weapon hold")
	quit()


## The no-weapon state has to be imposed on the RIG too: hold_on/hold_r/hold_roll
## are published properties that Combat only refreshes while it has a weapon, so
## whatever the last armed frame left there would otherwise persist.
func _no_hold(rig: Node3D) -> void:
	rig.set("hold_on", false)
	rig.set("hold_r", Vector3.ZERO)
	rig.set("hold_l", Vector3.ZERO)
	rig.set("hold_roll", Vector3.ZERO)
	rig.set("_hold_blend", 0.0)


## One frame of the rig's own pose solver. `animate()` is the only function that
## writes the bones, so stepping it directly measures exactly what the game
## renders — with Combat out of the way the hold is whatever state was set above.
func _steps(n: int, speaking: bool) -> void:
	var rig: Node3D = _main.player.rig
	for i in n:
		rig.call("animate", DT, 0.0, speaking, "" if not speaking else "explain")
		await process_frame


func _report(id: String, rig: Node3D, label: String) -> void:
	var sk: Skeleton3D = rig.get("skel") as Skeleton3D
	if sk == null:
		return
	var meshes: Array = []
	_collect(rig, meshes)
	for mi in meshes:
		var m: MeshInstance3D = mi
		if m.mesh == null or m.skin == null:
			continue
		var arr: Array = m.mesh.surface_get_arrays(0)
		var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
		var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
		var weights: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
		var idx: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
		var nv := verts.size()
		var rp := PackedVector3Array()
		var pp := PackedVector3Array()
		rp.resize(nv)
		pp.resize(nv)
		var per_bone := {}
		for v in nv:
			var r := Vector3.ZERO
			var q := Vector3.ZERO
			var ws := 0.0
			var dom := -1
			var dw := 0.0
			for k in 4:
				var o := v * 4 + k
				if o >= bones.size():
					break
				var bi := int(bones[o])
				var w := float(weights[o])
				if w <= 0.0 or bi < 0 or bi >= sk.get_bone_count() \
						or bi >= m.skin.get_bind_count():
					continue
				ws += w
				if w > dw:
					dw = w
					dom = bi
				var bind := m.skin.get_bind_pose(bi)
				r += (sk.get_bone_global_rest(bi) * bind) * verts[v] * w
				q += (sk.get_bone_global_pose(bi) * bind) * verts[v] * w
			if ws > 1e-4:
				r /= ws
				q /= ws
			rp[v] = r
			pp[v] = q
			if dom >= 0:
				per_bone[v] = dom
		var torn := 0
		var torn_abs := 0
		var edges := 0
		var worst := 0.0
		var worst_at := -1
		var seen := {}
		var i := 0
		while i + 2 < idx.size():
			for pair in [[idx[i], idx[i + 1]], [idx[i + 1], idx[i + 2]],
					[idx[i + 2], idx[i]]]:
				var a := int(pair[0])
				var b := int(pair[1])
				if a < 0 or b < 0 or a >= nv or b >= nv:
					continue
				var key := mini(a, b) * 100000 + maxi(a, b)
				if seen.has(key):
					continue
				seen[key] = true
				edges += 1
				var rr := rp[a].distance_to(rp[b])
				if rr < 1e-4:
					continue
				var gap := pp[a].distance_to(pp[b])
				var ratio := gap / rr
				if ratio > 2.0:
					torn += 1
					# The ratio alone is not evidence. Where two adjacent vertices sit
					# on top of each other at bind time (mouth interior, where the
					# upper and lower lip meet) a one-millimetre move is a 30x stretch
					# and nothing is actually torn — the jaw is just opening. An edge
					# only counts as a visible tear when the gap it opens is bigger
					# than the tolerance below.
					if gap > TEAR_ABS:
						torn_abs += 1
						if ratio > worst:
							worst = ratio
							worst_at = a
			i += 3
		var worst_bone := ""
		if worst_at >= 0 and per_bone.has(worst_at):
			worst_bone = sk.get_bone_name(int(per_bone[worst_at]))
		print("%-8s %-16s torn %4d/%-6d  visible %4d  worst %5.1fx %.3fm  bone=%s" % [
			id, label, torn, edges, torn_abs, worst,
			pp[worst_at].distance_to(rp[worst_at]) if worst_at >= 0 else 0.0,
			worst_bone])


func _collect(n: Node, out: Array) -> void:
	if n is MeshInstance3D:
		out.append(n)
	for c in n.get_children():
		_collect(c, out)