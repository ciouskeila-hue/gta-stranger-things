extends SceneTree
## Is the shin tear a WEIGHT SEAM (two dominant bones bridged by one edge) or a
## single bone moving a shell, and does it survive standing still?
##
## `probe_edge_stretch.gd` counted 56 edges >2x at rest y 0.1-0.2 and stopped
## there: it prints only each endpoint's dominant bone, not the full influence
## list, not the rest length of the edge, and not whether the two ends share a
## dominant bone. Those three numbers are what separate the possible causes:
##
##   rest length ~0 and different weight sets  -> the edge spans a crack/seam in
##                                                the mesh, and the ratio is a
##                                                divide-by-almost-zero artefact
##   rest length normal and dominant bones differ -> a weight seam between bones
##   dominant bones the same, normal rest length   -> one bone moves the shell,
##                                                so the tear is in the pose/IK
##
## It also runs the same rig at speed 2.4 (gait) and at speed 0 after the gait has
## fully eased out, aggregating the worst ratio per edge over a full stride. If
## the tears are gait-only, they vanish in the second pass and the IK/pose is the
## cause; if they persist standing, they live in the bind/weights/geometry.
##
##   & $g --path <proj> -s probe_shin_edges.gd [rig_id]

var _who := "mike_fixed"
const RATIO_MIN := 2.0
const SEAM_LEN := 0.006      # same threshold as rig.gd CRACK_WELD
const BANDS := 30            # rest-y histogram, 0.1 m bands


func _initialize() -> void:
	var a := OS.get_cmdline_user_args()
	if a.is_empty():
		a = OS.get_cmdline_args()
	var sanity := false
	var keep: Array = []
	for i in a.size():
		var t := String(a[i])
		if t == "sanity":
			sanity = true
		elif t.begins_with("probe_shin_edges") or t.begins_with("-s") or t == "--path" \
				or t.begins_with("C:") or t.begins_with("res://"):
			continue
		else:
			keep.append(t)
	a = keep
	if a.size() > 0:
		_who = String(a[0])
	if sanity:
		await _sanity()
	else:
		await _run()
	quit()


## ARRAY_BONES could mean "skeleton bone index" or "index into Skin.get_bind_pose".
## Every reading above depends on which. Settle it by loading the raw model, doing
## NOTHING to it, and skinning with each interpretation: at rest the correct one
## reproduces the authored vertex positions, the wrong one does not.
func _sanity() -> void:
	var inst: Node3D = (load("res://assets/people/mike_fixed.glb") as PackedScene).instantiate()
	get_root().add_child(inst)
	for i in 4:
		await process_frame
	var sk := _skel(inst)
	var mi := _mesh(inst)
	var arr: Array = mi.mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
	var wts: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
	var nb := mi.skin.get_bind_count()
	print("=== bind sanity: skel bones=%d  skin binds=%d  max ARRAY_BONES index=%d" % [
		sk.get_bone_count(), nb, _max_index(bones)])
	var gp: Array = []
	_bone_global(sk, gp)
	var e_direct := 0.0
	var e_bind := 0.0
	var bind_bone := PackedInt32Array()
	bind_bone.resize(nb)
	var names := 0
	for b in nb:
		var bi := mi.skin.get_bind_bone(b)
		if bi < 0:
			bi = sk.find_bone(String(mi.skin.get_bind_name(b)))
		bind_bone[b] = bi
		if String(mi.skin.get_bind_name(b)) != "":
			names += 1
	print("  binds with a name: %d  binds with resolvable bone: %d" % [
		names, _count_ge0(bind_bone)])
	for v in verts.size():
		var acc_a := Vector3.ZERO
		var acc_b := Vector3.ZERO
		var wa := 0.0
		var wb := 0.0
		for k in 4:
			var b := int(bones[v * 4 + k])
			var w := float(wts[v * 4 + k])
			if w <= 0.0:
				continue
			var bind: Transform3D = mi.skin.get_bind_pose(b)
			if b < sk.get_bone_count():
				acc_a += (gp[b] as Transform3D) * bind * verts[v] * w
				wa += w
			var bi2 := bind_bone[b]
			if bi2 >= 0 and bi2 < gp.size():
				acc_b += (gp[bi2] as Transform3D) * bind * verts[v] * w
				wb += w
		if wa > 1e-5:
			e_direct = maxf(e_direct, (acc_a / wa).distance_to(verts[v]))
		if wb > 1e-5:
			e_bind = maxf(e_bind, (acc_b / wb).distance_to(verts[v]))
	print("  at rest, max |skinned - authored| :  direct-index %.6f m   via-bind-bone %.6f m" % [
		e_direct, e_bind])
	print("  CORRECT interpretation: %s" % ("DIRECT (ARRAY_BONES -> skeleton bone)"
		if e_direct < e_bind else "VIA SKIN BIND (get_bind_bone)"))


func _max_index(p: PackedInt32Array) -> int:
	var m := -1
	for i in p.size():
		if p[i] > m:
			m = p[i]
	return m


func _count_ge0(p: PackedInt32Array) -> int:
	var n := 0
	for i in p.size():
		if p[i] >= 0:
			n += 1
	return n


func _skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _skel(c)
		if r:
			return r
	return null


func _mesh(n: Node) -> MeshInstance3D:
	if n is MeshInstance3D and n.skin != null:
		return n
	for c in n.get_children():
		var r := _mesh(c)
		if r:
			return r
	return null


func _run() -> void:
	var main: Node3D = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	get_root().add_child(main)
	for i in 40:
		await process_frame
	main.call("freeze_quality", 0.5, 2)
	main.set_process(false)
	if String(main.player.rig.rig_id) != _who:
		main.call("_swap_hero", _who)
		for i in 16:
			await process_frame
	var rig: Node3D = main.player.rig
	var sk: Skeleton3D = rig.get("skel") as Skeleton3D
	if sk == null:
		print("NO SKELETON on rig %s" % _who)
		return
	var meshes: Array = []
	_collect(rig, meshes)
	var ctxs: Array = []
	for mi in meshes:
		var m: MeshInstance3D = mi
		if m.mesh == null or m.skin == null:
			continue
		ctxs.append(_make_ctx(m, sk))
	print("=== rig %s   skel bones=%d   skinned meshes=%d   verts=%d" % [
		_who, sk.get_bone_count(), ctxs.size(), _total_verts(ctxs)])

	# ---- PASS 1: gait, speed 2.4 (walking cadence) -------------------------
	for i in 60:
		rig.call("animate", 1.0 / 60.0, 2.4, false, "")
	var gait := _aggregate(rig, ctxs, sk, 30, 3, 1.0 / 60.0, 2.4)
	print("\n--- PASS 1: walking, speed 2.4  (rig _speed=%.3f _gait_w=%.3f _phase=%.3f)" % [
		float(rig.get("_speed")), float(rig.get("_gait_w")), float(rig.get("_phase"))])
	_report(ctxs, sk, gait, "walking speed=2.4")

	# ---- PASS 2: standing still --------------------------------------------
	# 180 frames = 3 s at 60 Hz. `_speed` eases at 9/s and `_gait_w` at 6/s, so
	# both are at machine zero by the end: this is a neutral stand, not a
	# frozen mid-stride pose.
	for i in 180:
		rig.call("animate", 1.0 / 60.0, 0.0, false, "")
	var stand := _aggregate(rig, ctxs, sk, 6, 1, 1.0 / 60.0, 0.0)
	print("\n--- PASS 2: standing, speed 0  (rig _speed=%.5f _gait_w=%.6f _phase=%.3f)" % [
		float(rig.get("_speed")), float(rig.get("_gait_w")), float(rig.get("_phase"))])
	_report(ctxs, sk, stand, "standing speed=0")
	_print_foot_gap(sk, "rig's own standstill pose")

	# What the pose is DOING to the leg bones at this standstill, and what the
	# IK was told the leg measures. A shin length equal to the thigh length means
	# the solver is bending the knee to an anatomically impossible angle.
	_print_leg_geo(rig)
	_print_leg_bones(sk)
	_print_weight_seam_stats(ctxs, stand)

	# ---- PASS 3: same standstill, but the leg solved with the TRUE shin ------
	# leg_geo hands _solve_ik `shin = |lowerleg - upperleg|`, which is the thigh
	# again (measured equal to `thigh` above). The real shin is
	# |foot - lowerleg|. If re-solving with the real length collapses the tear,
	# the duplicated segment is the cause and nothing in the bind needs touching.
	var fixed := _refit_legs(sk)
	_bone_global(sk, [])
	# `_aggregate` with a sample calls animate(), which would overwrite the legs.
	# Sample the CURRENT pose instead, the same way `_aggregate` does after its ticks.
	var stand_fixed := _aggregate(rig, ctxs, sk, 1, 0, 1.0 / 60.0, 0.0)
	print("\n--- PASS 3: standing, same pose, leg re-solved with TRUE shin length")
	for side in fixed:
		print("  %s  l1(thigh) %.4f  l2(shin, was %.4f) %.4f  knee %s" % [
			side, float(fixed[side][0]), float(fixed[side][1]), float(fixed[side][2]),
			String(fixed[side][3])])
	_report(ctxs, sk, stand_fixed, "standstill with true shin length")
	_refit_legs_gait(sk, rig, ctxs)


## Re-solve both legs with the real shin length and write the result into the
## skeleton, exactly as `_aim` does (basis = Basis(q) * rest_basis, origin = from).
## The tear, measured as the one number that cannot be a weights artifact: how far
## the shin's own end (what the lowerleg transform actually produces) sits from
## where the ankle is pinned. The foot is written with an ABSOLUTE override at the
## IK target, so wherever the shin falls short, the foot teleports to the target
## anyway and the skin between them must bridge the difference.
func _print_foot_gap(sk: Skeleton3D, label: String) -> void:
	print("  --- shin-end vs pinned ankle (%s):" % label)
	for side in ["l", "r"]:
		var iu := sk.find_bone("upperleg_" + side)
		var il := sk.find_bone("lowerleg_" + side)
		var ift := sk.find_bone("foot_" + side)
		if iu < 0 or il < 0 or ift < 0:
			continue
		var root_rest := sk.get_bone_global_rest(iu).origin
		var knee_rest := sk.get_bone_global_rest(il).origin
		var ankle_rest := sk.get_bone_global_rest(ift).origin
		var root := sk.get_bone_global_pose(iu).origin
		var shin_len := knee_rest.distance_to(ankle_rest)
		var dir := (sk.get_bone_global_pose(il).basis
			* (sk.get_bone_global_rest(il).basis.inverse() * (ankle_rest - knee_rest))).normalized()
		var shin_end := sk.get_bone_global_pose(il).origin + dir * shin_len
		var pinned := sk.get_bone_global_pose(ift).origin
		print("    %s  root-ankle %.4f  thigh+shin(used) %.4f  shin_len %.4f  |shin_end - pinned ankle| = %.4f m" % [
			side, root.distance_to(pinned),
			float((sk.get_bone_global_pose(iu).origin.distance_to(
				sk.get_bone_global_pose(il).origin))) +
				(sk.get_bone_global_pose(il).origin.distance_to(pinned)),
			shin_len, shin_end.distance_to(pinned)])


func _refit_legs_gait(sk: Skeleton3D, rig: Node3D, ctxs: Array) -> void:
	print("\n--- PASS 4: walking pose, leg re-solved with TRUE shin length (one frame)")
	# Re-enter the walking pose on a fresh animate() so the arms/spine/python are
	# the ones the gait produces, then override ONLY the legs.
	for i in 60:
		rig.call("animate", 1.0 / 60.0, 2.4, false, "")
	_refit_legs(sk)
	_bone_global(sk, [])
	var res := _aggregate(rig, ctxs, sk, 1, 0, 1.0 / 60.0, 2.4)
	_report(ctxs, sk, res, "walking with true shin length")


func _refit_legs(sk: Skeleton3D) -> Dictionary:
	var out := {}
	for side in ["l", "r"]:
		var iu := sk.find_bone("upperleg_" + side)
		var il := sk.find_bone("lowerleg_" + side)
		var ift := sk.find_bone("foot_" + side)
		if iu < 0 or il < 0 or ift < 0:
			continue
		var r_root := sk.get_bone_global_rest(iu).origin
		var r_knee := sk.get_bone_global_rest(il).origin
		var r_ankle := sk.get_bone_global_rest(ift).origin
		var l1 := r_root.distance_to(r_knee)
		var l2_true := r_knee.distance_to(r_ankle)
		var l2_used := l1
		var root := sk.get_bone_global_pose(iu).origin
		var ankle := sk.get_bone_global_pose(ift).origin
		var res := _ik(root, ankle, l1, l2_true, Vector3(0, 0, 1))
		var knee: Vector3 = res[0]
		var end: Vector3 = res[1]
		_aim_like(sk, iu, r_root, r_knee, root, knee - root)
		_aim_like(sk, il, r_knee, r_ankle, knee, end - knee)
		out[side] = [l1, l2_used, l2_true, "at (%.3f %.3f %.3f) vs pose knee (%.3f %.3f %.3f)" % [
			knee.x, knee.y, knee.z,
			sk.get_bone_global_pose(il).origin.x, sk.get_bone_global_pose(il).origin.y,
			sk.get_bone_global_pose(il).origin.z]]
	return out


func _aim_like(sk: Skeleton3D, idx: int, rest_self: Vector3, rest_child: Vector3,
		from: Vector3, dir: Vector3) -> void:
	var rest_basis := sk.get_bone_global_rest(idx).basis
	var rest_dir := (rest_child - rest_self).normalized()
	var want := dir.normalized()
	if want.length_squared() < 1e-8:
		return
	var q := Quaternion(rest_dir, want)
	if rest_dir.dot(want) < -0.9999:
		q = Quaternion(Vector3.UP, PI)
	sk.set_bone_global_pose_override(idx, Transform3D(Basis(q) * rest_basis, from), 1.0, true)


## Same solver as rig.gd `_solve_ik`.
func _ik(root: Vector3, target: Vector3, l1: float, l2: float, pole: Vector3) -> Array:
	var to_t := target - root
	var d := to_t.length()
	if d < 1e-5:
		return [root + Vector3(0, -l1, 0), target]
	var n: Vector3 = to_t / d
	var dc := clampf(d, absf(l1 - l2) + 1e-4, l1 + l2 - 1e-4)
	var cos_a := clampf((l1 * l1 + dc * dc - l2 * l2) / (2.0 * l1 * dc), -1.0, 1.0)
	var a := acos(cos_a)
	var perp: Vector3 = pole - n * pole.dot(n)
	if perp.length_squared() < 1e-8:
		perp = n.cross(Vector3.RIGHT)
		if perp.length_squared() < 1e-8:
			perp = n.cross(Vector3.UP)
	perp = perp.normalized()
	var mid := root + (n * cos(a) + perp * sin(a)) * l1
	return [mid, root + n * dc]


func _find(sk: Skeleton3D, n: String) -> int:
	var i := sk.find_bone(n)
	if i >= 0:
		return i
	for b in sk.get_bone_count():
		var nm := String(sk.get_bone_name(b))
		if nm.ends_with(n) or nm.ends_with(":" + n):
			return b
	return -1


func _print_leg_geo(rig: Node3D) -> void:
	var lg = rig.get("leg_geo")
	print("\n--- leg_geo as handed to _solve_ik (thigh=l1, shin=l2):")
	if not (lg is Dictionary):
		print("  leg_geo missing")
		return
	for side in ["l", "r"]:
		var g: Dictionary = (lg as Dictionary).get(side, {})
		if g.is_empty():
			continue
		print("  %s  thigh %.4f  shin %.4f  leg(root->ankle) %.4f  dy %.4f  dx %+.4f" % [
			side, float(g["thigh"]), float(g["shin"]), float(g["leg"]),
			float(g["dy"]), float(g["dx"])])


func _print_leg_bones(sk: Skeleton3D) -> void:
	print("\n--- skeleton bone names:")
	var names: Array = []
	for i in sk.get_bone_count():
		names.append("%d:%s" % [i, sk.get_bone_name(i)])
	print("  " + ", ".join(names))
	print("--- leg bones: rest origin vs THIS standstill pose")
	for n in ["hip", "upperleg_l", "lowerleg_l", "foot_l", "upperleg_r", "lowerleg_r", "foot_r"]:
		var i := _find(sk, n)
		if i < 0:
			continue
		var r := sk.get_bone_global_rest(i)
		var p := sk.get_bone_global_pose(i)
		var ang := rad_to_deg((r.basis.orthonormalized().inverse()
			* p.basis.orthonormalized()).get_rotation_quaternion().get_angle())
		print("  %-12s rest (%.3f %.3f %.3f)  pose (%.3f %.3f %.3f)  origin moved %.4f m  basis rotated %.1f deg" % [
			n, r.origin.x, r.origin.y, r.origin.z, p.origin.x, p.origin.y, p.origin.z,
			r.origin.distance_to(p.origin), ang])


## The dominant-bone label is too coarse: two vertices whose argmax bone is the
## same can still carry wildly different blends, and two vertices can bridge two
## bones with almost identical weights. What separates "weight seam" from "a
## single bone moving a shell" is the DISTANCE between the two weight vectors, so
## measure that against the same statistic over all unstretched edges.
func _print_weight_seam_stats(ctxs: Array, stand: Dictionary) -> void:
	var stretched: Array = []
	var plain: Array = []
	for mi in ctxs.size():
		var ctx: Dictionary = ctxs[mi]
		var verts: PackedVector3Array = ctx["verts"]
		var idx: PackedInt32Array = ctx["idx"]
		var nv: int = ctx["nv"]
		var keys: Dictionary = stand["last"]
		var bad: Dictionary = {}
		for k in keys:
			var r: Array = keys[k]
			if int(r[4]) == mi:
				bad[(int(r[2]) * nv) + int(r[3])] = true
		for t in range(0, idx.size(), 3):
			for pair in [[int(idx[t]), int(idx[t + 1])], [int(idx[t + 1]), int(idx[t + 2])],
					[int(idx[t + 2]), int(idx[t])]]:
				var a := mini(int(pair[0]), int(pair[1]))
				var b := maxi(int(pair[0]), int(pair[1]))
				if a == b or verts[a].distance_to(verts[b]) < 1e-5:
					continue
				var d := _wdist(ctx, a, b)
				if bad.has((a * nv) + b):
					stretched.append([d, a, b, mi])
				elif stretched.size() < 100000:
					plain.append(d)
	if stretched.is_empty():
		print("\n--- weight-seam stats: no stretched edges at standstill")
		return
	stretched.sort_custom(func(x, y): return float(x[0]) > float(y[0]))
	var near_zero := 0
	var cross := 0
	var side_bad := 0
	for r in stretched:
		if float(r[0]) < 0.05:
			near_zero += 1
		var ctx: Dictionary = ctxs[int(r[3])]
		if _opposite_side(ctx, int(r[1]), int(r[2])):
			cross += 1
		if _has_opposite_side(ctx, int(r[1])) or _has_opposite_side(ctx, int(r[2])):
			side_bad += 1
	var pm := _median(plain)
	var sm := _median(stretched.map(func(r): return float(r[0])))
	print("\n--- weight vectors: L1 distance between the two endpoints of an edge")
	print("  stretched edges: n=%d  median L1 %.3f  <0.05 (near-identical, so NOT a seam): %d" % [
		stretched.size(), sm, near_zero])
	print("  all other edges: n=%d  median L1 %.3f" % [plain.size(), pm])
	print("  stretched edges whose two ends follow OPPOSITE sides: %d" % cross)
	print("  stretched edges with an end carrying >0.05 weight to the OPPOSITE side: %d" % side_bad)
	print("  worst weight distances:")
	for r in stretched.slice(0, 6):
		var ctx: Dictionary = ctxs[int(r[3])]
		print("    L1 %.3f  v%d(%s)  v%d(%s)" % [
			float(r[0]), int(r[1]), _wstr(ctx, int(r[1])),
			int(r[2]), _wstr(ctx, int(r[2]))])


func _median(arr: Array) -> float:
	if arr.is_empty():
		return 0.0
	var c := arr.duplicate()
	c.sort()
	return float(c[c.size() / 2])


## Weight-vector L1 distance on the union of the two vertices' influences.
func _wdist(ctx: Dictionary, a: int, b: int) -> float:
	var bones: PackedInt32Array = ctx["bones"]
	var wts: PackedFloat32Array = ctx["wts"]
	var m := {}
	for k in 4:
		var w := float(wts[a * 4 + k])
		if w <= 0.001:
			continue
		var bn := int(bones[a * 4 + k])
		m[bn] = float(m.get(bn, 0.0)) + w
	for k in 4:
		var w := float(wts[b * 4 + k])
		if w <= 0.001:
			continue
		var bn := int(bones[b * 4 + k])
		m[bn] = float(m.get(bn, 0.0)) - w
	var s := 0.0
	for k in m:
		s += absf(float(m[k]))
	return s


func _side_of(ctx: Dictionary, v: int) -> String:
	var bones: PackedInt32Array = ctx["bones"]
	var wts: PackedFloat32Array = ctx["wts"]
	var bn: PackedStringArray = ctx["bind_name"]
	var best := ""
	var bw := 0.0
	for k in 4:
		var w := float(wts[v * 4 + k])
		var b := int(bones[v * 4 + k])
		if w <= bw or b < 0 or b >= bn.size():
			continue
		var nm := String(bn[b])
		if nm.ends_with("_l"):
			best = "l"
			bw = w
		elif nm.ends_with("_r"):
			best = "r"
			bw = w
	return best


func _opposite_side(ctx: Dictionary, a: int, b: int) -> bool:
	var sa := _side_of(ctx, a)
	var sb := _side_of(ctx, b)
	return sa != "" and sb != "" and sa != sb


func _has_opposite_side(ctx: Dictionary, v: int) -> bool:
	var bones: PackedInt32Array = ctx["bones"]
	var wts: PackedFloat32Array = ctx["wts"]
	var bn: PackedStringArray = ctx["bind_name"]
	var mine := _side_of(ctx, v)
	if mine == "":
		return false
	var other := "r" if mine == "l" else "l"
	for k in 4:
		var w := float(wts[v * 4 + k])
		var b := int(bones[v * 4 + k])
		if w <= 0.05 or b < 0 or b >= bn.size():
			continue
		if String(bn[b]).ends_with("_" + other):
			return true
	return false


# ---------------------------------------------------------------------------
#  Setup / geometry
# ---------------------------------------------------------------------------

func _make_ctx(m: MeshInstance3D, sk: Skeleton3D) -> Dictionary:
	var arr: Array = m.mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	var idx: PackedInt32Array = arr[Mesh.ARRAY_INDEX]
	var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
	var wts: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
	var nv := verts.size()
	var nb := m.skin.get_bind_count()
	# ARRAY_BONES indexes the SKIN's bind list (glTF JOINTS_0 semantics), so each
	# bind must be resolved to its skeleton bone for the pose lookup.
	var bind_xf: Array = []
	var bind_bone := PackedInt32Array()
	var bind_name := PackedStringArray()
	bind_bone.resize(nb)
	bind_name.resize(nb)
	for b in nb:
		bind_xf.append(m.skin.get_bind_pose(b))
		var nm := String(m.skin.get_bind_name(b))
		var bi := m.skin.get_bind_bone(b)
		if bi < 0 and nm != "":
			bi = sk.find_bone(nm)
		bind_bone[b] = bi
		if nm == "" and bi >= 0:
			nm = sk.get_bone_name(bi)
		bind_name[b] = nm if nm != "" else "?"
	var dom := PackedInt32Array()
	var domn := PackedStringArray()
	dom.resize(nv)
	domn.resize(nv)
	for v in nv:
		var d := -1
		var dw := -1.0
		for k in 4:
			var w := float(wts[v * 4 + k])
			var b := int(bones[v * 4 + k])
			if w > dw and w > 0.0 and b >= 0 and b < nb:
				dw = w
				d = b
		dom[v] = d
		domn[v] = bind_name[d] if d >= 0 else "?"
	return {
		"mi": m, "verts": verts, "idx": idx, "bones": bones, "wts": wts,
		"nv": nv, "bind_xf": bind_xf, "bind_bone": bind_bone,
		"bind_name": bind_name, "dom": dom, "dom_name": domn,
	}


func _total_verts(ctxs: Array) -> int:
	var n := 0
	for c in ctxs:
		n += int((c as Dictionary)["nv"])
	return n


func _bone_global(sk: Skeleton3D, out: Array) -> void:
	if sk.has_method("force_update_all_bone_transforms"):
		sk.force_update_all_bone_transforms()
	var bc := sk.get_bone_count()
	out.clear()
	out.resize(bc)
	for b in bc:
		out[b] = sk.get_bone_global_pose(b)


## Skinned vertex positions in mesh space, same formula/shape as
## probe_edge_stretch.gd so the numbers stay comparable with the known 56.
func _posed(ctx: Dictionary, gp: Array) -> PackedVector3Array:
	var nv: int = ctx["nv"]
	var verts: PackedVector3Array = ctx["verts"]
	var bones: PackedInt32Array = ctx["bones"]
	var wts: PackedFloat32Array = ctx["wts"]
	var bind_xf: Array = ctx["bind_xf"]
	var bind_bone: PackedInt32Array = ctx["bind_bone"]
	var bc := gp.size()
	var out := PackedVector3Array()
	out.resize(nv)
	for v in nv:
		var acc := Vector3.ZERO
		var wsum := 0.0
		for k in 4:
			var b := int(bones[v * 4 + k])
			var w := float(wts[v * 4 + k])
			if w <= 0.0 or b < 0 or b >= bind_xf.size():
				continue
			var bi := bind_bone[b]
			if bi < 0 or bi >= bc:
				continue
			acc += (gp[bi] as Transform3D) * (bind_xf[b] as Transform3D) * verts[v] * w
			wsum += w
		if wsum > 1e-5:
			acc /= wsum
		out[v] = acc
	return out


# ---------------------------------------------------------------------------
#  Sampling: worst ratio per edge over several gait samples
# ---------------------------------------------------------------------------

func _aggregate(rig: Node3D, ctxs: Array, sk: Skeleton3D, samples: int,
		ticks_per_sample: int, dt: float, speed: float) -> Dictionary:
	var all := {}         # key -> [ratio, pl, a, b, mi]
	var last := {}        # same, for the final sample only
	var gp: Array = []
	for s in samples:
		for t in ticks_per_sample:
			rig.call("animate", dt, speed, false, "")
		_bone_global(sk, gp)
		var frame := {}
		for mi in ctxs.size():
			var ctx: Dictionary = ctxs[mi]
			var pg := _posed(ctx, gp)
			_scan_edges(ctx, mi, pg, frame, all)
		if s == samples - 1:
			last = frame
	return {"all": all, "last": last}


func _scan_edges(ctx: Dictionary, mi: int, pg: PackedVector3Array,
		frame: Dictionary, all: Dictionary) -> void:
	var verts: PackedVector3Array = ctx["verts"]
	var idx: PackedInt32Array = ctx["idx"]
	var nv: int = ctx["nv"]
	for t in range(0, idx.size(), 3):
		var i0 := int(idx[t])
		var i1 := int(idx[t + 1])
		var i2 := int(idx[t + 2])
		_edge(ctx, mi, i0, i1, pg, frame, all)
		_edge(ctx, mi, i1, i2, pg, frame, all)
		_edge(ctx, mi, i2, i0, pg, frame, all)
	# silence the unused-var warning path
	if nv == 0:
		return


func _edge(ctx: Dictionary, mi: int, ia: int, ib: int, pg: PackedVector3Array,
		frame: Dictionary, all: Dictionary) -> void:
	var a := mini(ia, ib)
	var b := maxi(ia, ib)
	if a == b:
		return
	var verts: PackedVector3Array = ctx["verts"]
	var nv: int = ctx["nv"]
	var rl := verts[a].distance_to(verts[b])
	if rl < 1e-5:
		return
	var pl := pg[a].distance_to(pg[b])
	var ratio := pl / rl
	if ratio < RATIO_MIN:
		return
	var key := (mi * nv + a) * nv + b
	var rec := [ratio, pl, a, b, mi]
	if not frame.has(key) or float(frame[key][0]) < ratio:
		frame[key] = rec
	if not all.has(key) or float(all[key][0]) < ratio:
		all[key] = rec


# ---------------------------------------------------------------------------
#  Report
# ---------------------------------------------------------------------------

func _report(ctxs: Array, sk: Skeleton3D, res: Dictionary, label: String) -> void:
	var all: Dictionary = res["all"]
	var last: Dictionary = res["last"]
	var keys: Array = all.keys()
	keys.sort_custom(func(x, y): return float(all[x][0]) > float(all[y][0]))
	print("  edges >%.1fx in ANY sampled frame: %d     in FINAL frame: %d" % [
		RATIO_MIN, keys.size(), last.size()])
	if keys.is_empty():
		print("  NONE.")
		return

	var same := 0
	var differ := 0
	var seam := 0
	var same_weights := 0
	var len_hist := [0, 0, 0, 0]     # <6mm, <20mm, <50mm, >=50mm
	var pair_hist := {}
	var band := PackedInt32Array()
	band.resize(BANDS)
	var vset := {}
	var rest_ys := PackedFloat32Array()
	var rows: Array = []
	for k in keys:
		var r: Array = all[k]
		var mi := int(r[4])
		var ctx: Dictionary = ctxs[mi]
		var verts: PackedVector3Array = ctx["verts"]
		var domn: PackedStringArray = ctx["dom_name"]
		var a := int(r[2])
		var b := int(r[3])
		var rl := verts[a].distance_to(verts[b])
		var da := String(domn[a])
		var db := String(domn[b])
		if da == db:
			same += 1
		else:
			differ += 1
		var pair: Array = [da, db]
		pair.sort()
		var pk: String = String(pair[0]) + " | " + String(pair[1])
		pair_hist[pk] = int(pair_hist.get(pk, 0)) + 1
		if rl < SEAM_LEN:
			seam += 1
			len_hist[0] += 1
		elif rl < 0.02:
			len_hist[1] += 1
		elif rl < 0.05:
			len_hist[2] += 1
		else:
			len_hist[3] += 1
		if _wstr(ctx, a) == _wstr(ctx, b):
			same_weights += 1
		var ya := verts[a].y
		var yb := verts[b].y
		var band_i := clampi(int((ya + yb) * 0.5 / 0.1), 0, BANDS - 1)
		band[band_i] += 1
		vset[a] = true
		vset[b] = true
		rest_ys.append((ya + yb) * 0.5)
		rows.append([float(r[0]), float(r[1]), mi, a, b, rl])

	print("  dominant bones DIFFER: %d      SAME: %d      endpoints with IDENTICAL weight sets: %d" % [
		differ, same, same_weights])
	print("  rest length of stretched edges:  <6mm (CRACK_WELD) %d   <20mm %d   <50mm %d   >=50mm %d" % [
		len_hist[0], len_hist[1], len_hist[2], len_hist[3]])
	var s := ""
	for i in BANDS:
		if band[i] == 0:
			continue
		s += "b%d:%d " % [i, band[i]]
	print("  by rest y (band = int(y/0.1), midpoint of the edge): " + s)
	rest_ys.sort()
	print("  rest-y range of stretched edges: %.3f .. %.3f" % [
		float(rest_ys[0]), float(rest_ys[rest_ys.size() - 1])])
	print("  distinct vertices involved: %d" % vset.size())

	print("  bone-pair histogram (dominant | dominant):")
	var pairs: Array = pair_hist.keys()
	pairs.sort_custom(func(x, y): return int(pair_hist[x]) > int(pair_hist[y]))
	for p in pairs.slice(0, 12):
		print("    %-28s %d" % [String(p), int(pair_hist[p])])

	print("  worst edges (ratio, rest len -> posed len, both rest endpoints):")
	for r in rows.slice(0, 20):
		var mi := int(r[2])
		var ctx: Dictionary = ctxs[mi]
		_report_row(ctx, mi, r)
	if rows.size() > 20:
		print("  ... %d more" % (rows.size() - 20))


func _report_row(ctx: Dictionary, mi: int, r: Array) -> void:
	var verts: PackedVector3Array = ctx["verts"]
	var domn: PackedStringArray = ctx["dom_name"]
	var a := int(r[3])
	var b := int(r[4])
	var ya := verts[a].y
	var yb := verts[b].y
	var tag := "SAME-DOM"
	if String(domn[a]) != String(domn[b]):
		tag = "DOM-DIFF"
	if float(r[5]) < SEAM_LEN:
		tag += " SEAM"
	print("    [m%d] x%.2f  rest %.5f -> posed %.4f   %s" % [
		mi, float(r[0]), float(r[5]), float(r[1]), tag])
	print("         A v%-5d y=%.3f b%d  %-24s wsum %.2f  %s" % [
		a, ya, clampi(int(ya / 0.1), 0, BANDS - 1), String(domn[a]),
		_wsum(ctx, a), _wstr(ctx, a)])
	print("         B v%-5d y=%.3f b%d  %-24s wsum %.2f  %s" % [
		b, yb, clampi(int(yb / 0.1), 0, BANDS - 1), String(domn[b]),
		_wsum(ctx, b), _wstr(ctx, b)])


func _wstr(ctx: Dictionary, v: int) -> String:
	var bones: PackedInt32Array = ctx["bones"]
	var wts: PackedFloat32Array = ctx["wts"]
	var bn: PackedStringArray = ctx["bind_name"]
	var parts: Array = []
	for k in 4:
		var w := float(wts[v * 4 + k])
		if w <= 0.001:
			continue
		var b := int(bones[v * 4 + k])
		var nm: String = "?"
		if b >= 0 and b < bn.size():
			nm = String(bn[b])
		parts.append("%s:%.2f" % [nm, w])
	if parts.is_empty():
		return "none"
	return " ".join(parts)


func _wsum(ctx: Dictionary, v: int) -> float:
	var wts: PackedFloat32Array = ctx["wts"]
	var s := 0.0
	for k in 4:
		s += float(wts[v * 4 + k])
	return s


func _collect(n: Node, out: Array) -> void:
	if n is MeshInstance3D and (n as MeshInstance3D).skin != null:
		out.append(n)
	for c in n.get_children():
		_collect(c, out)