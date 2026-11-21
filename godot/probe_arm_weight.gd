extends SceneTree
## Does the GLB itself weight JACKET and JEANS vertices onto the arm bones?
##
## Everything before this measured the rig's rest pose, where every bone transform
## is the identity, so a vertex weighted 80% to `hand_r` cannot move and a
## perfect score proves nothing. The render proves the defect is there anyway:
## lift the arms and the jacket blows into wings and a denim sail stretches
## between the legs. This probe rotates the arm bones on the RAW scene, with no
## rig script, and counts what follows them.
##
##   & $g --path <proj> -s probe_arm_weight.gd mike

const MODELS := {
	"mike": "res://assets/people/mike_fixed.glb",
	"hopper": "res://assets/people/eric.glb",
	"carla": "res://assets/people/carla.glb",
	"eleven": "res://assets/people/claudia.glb",
}
const OUT := "res://shots/armweight"

var _who := "mike"


func _initialize() -> void:
	if OS.get_cmdline_user_args().size() > 0:
		_who = String(OS.get_cmdline_user_args()[0])
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var inst: Node3D = (load(String(MODELS[_who])) as PackedScene).instantiate()
	get_root().add_child(inst)
	for i in 4:
		await process_frame
	var sk := _skel(inst)
	var mi := _mesh(inst)
	if sk == null or mi == null or mi.skin == null:
		print("missing")
		quit()
		return
	var arr: Array = mi.mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
	var weights: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
	var nb := mi.skin.get_bind_count()
	# name -> weight sum and vertex count, for vertices that sit in the TORSO/LEG
	# band but are pulled by an arm bone.
	var arm_bones := {}
	for b in nb:
		var nm := String(mi.skin.get_bind_name(b))
		var low := nm.to_lower()
		if low.contains("hand") or low.contains("lowerarm") or low.contains("forearm") \
				or low.contains("upperarm") or low.contains("shoulder"):
			arm_bones[b] = nm
	print("=== %s  verts=%d  binds=%d  arm binds=%d" % [
		_who, verts.size(), nb, arm_bones.size()])
	var hits := {}
	var total_pull := 0.0
	var worst := 0.0
	var worst_at := Vector3.ZERO
	var worst_bone := ""
	var bad_verts := 0
	# Where on the BODY are the vertices that an arm bone owns? A sleeve is
	# legitimate; a hip is not. Printed as a y-band histogram per arm bone, because
	# the total count alone cannot tell the two apart and it is the torso/leg ones
	# that make the jacket wings and the denim sail.
	var bands := {}
	for v in verts.size():
		var p := verts[v]
		var aw := 0.0
		var abone := ""
		for k in 4:
			var o := v * 4 + k
			if o >= bones.size():
				break
			var bi := int(bones[o])
			var w := float(weights[o])
			if w <= 0.0 or bi < 0 or bi >= nb:
				continue
			if arm_bones.has(bi):
				if w > aw:
					aw = w
					abone = String(arm_bones[bi])
		if aw <= 0.0 or abone == "":
			continue
		var band := int(floor(p.y / 0.2))
		if not bands.has(abone):
			bands[abone] = {}
		var bm: Dictionary = bands[abone]
		bm[band] = int(bm.get(band, 0)) + 1
		# A vertex low on the body (legs / waist) or far from the arm bones in X
		# cannot legitimately belong to an arm.
		var low := p.y < 0.95 * 1.45
		var centre := absf(p.x) < 0.13
		if not (low or centre):
			continue
		bad_verts += 1
		total_pull += aw
		hits[abone] = int(hits.get(abone, 0)) + 1
		if aw > worst:
			worst = aw
			worst_at = p
			worst_bone = abone
	print("  torso/leg verts with any arm influence: %d" % bad_verts)
	print("  worst arm weight %.3f at %s (bone %s)" % [
		worst, _str(worst_at), worst_bone])
	var keys := hits.keys()
	keys.sort_custom(func(a, b): return int(hits[a]) > int(hits[b]))
	for k in keys.slice(0, 12):
		print("    %-14s %d verts" % [String(k), int(hits[k])])
	print("  y-band histogram per arm bone (band = 0.2 m, hips ~0.55-0.85, shoulders ~1.10-1.35):")
	for nm in bands:
		var bm: Dictionary = bands[nm]
		var parts: Array = []
		var all_bands := bm.keys()
		all_bands.sort()
		for band in all_bands:
			parts.append("%d:%.2f-%0.2f=%d" % [int(band), float(band) * 0.2,
				float(band) * 0.2 + 0.2, int(bm[band])])
		print("    %-14s %s" % [String(nm), " ".join(parts)])
	# How far a torso/leg vertex ACTUALLY travels when both arms are lifted 45 deg.
	sk.reset_bone_poses()
	var before := _posed(sk, mi)
	for side in ["l", "r", ""]:
		var ua := sk.find_bone(_pick(sk, ["upperarm_", "UpperArm", "LeftArm", "arm"], side))
		if ua >= 0:
			var q := Quaternion(Vector3(0, 0, 1), deg_to_rad(-45.0 if side == "l" else 45.0))
			sk.set_bone_pose_rotation(ua, q * sk.get_bone_pose_rotation(ua))
	for i in 3:
		await process_frame
	var after := _posed(sk, mi)
	var n_moved := 0
	var worst_move := 0.0
	var worst_i := -1
	for i in verts.size():
		var d := (after[i] as Vector3).distance_to(before[i] as Vector3)
		if verts[i].y < 1.0 and d > 0.03:
			n_moved += 1
		if d > worst_move:
			worst_move = d
			worst_i = i
	print("  rotating both upperarms 45 deg moves %d torso/leg verts > 3 cm, worst %.3f m at %s" % [
		n_moved, worst_move, _str(verts[worst_i]) if worst_i >= 0 else "?"])
	quit()


func _pick(sk: Skeleton3D, prefixes: Array, side: String) -> String:
	for b in sk.get_bone_count():
		var n := String(sk.get_bone_name(b)).to_lower()
		for p in prefixes:
			var pl := String(p).to_lower()
			if n.contains(pl):
				if side == "l" and (n.contains("_l") or n.contains("left")):
					return String(sk.get_bone_name(b))
				if side == "r" and (n.contains("_r") or n.contains("right")):
					return String(sk.get_bone_name(b))
	return ""


func _posed(sk: Skeleton3D, mi: MeshInstance3D) -> PackedVector3Array:
	var arr: Array = mi.mesh.surface_get_arrays(0)
	var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
	var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
	var weights: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
	var nb := mi.skin.get_bind_count()
	var out := PackedVector3Array()
	out.resize(verts.size())
	for v in verts.size():
		var p := Vector3.ZERO
		var ws := 0.0
		for k in 4:
			var o := v * 4 + k
			if o >= bones.size():
				break
			var bi := int(bones[o])
			var w := float(weights[o])
			if w <= 0.0 or bi < 0 or bi >= nb:
				continue
			ws += w
			p += (sk.get_bone_global_pose(bi) * mi.skin.get_bind_pose(bi)) * verts[v] * w
		if ws > 1e-4:
			p /= ws
		out[v] = p
	return out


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


func _str(v: Vector3) -> String:
	return "(%.3f %.3f %.3f)" % [v.x, v.y, v.z]