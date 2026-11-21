extends SceneTree
## The raw GLB is clean; the same model inside the rig has its jacket blown out
## into wings and its jeans stretched into a web between the legs — at REST, before
## any gesture. So the pose is not the cause; something the rig does to the MESH or
## to the BINDS is. This isolates which, and on which mesh.
##
## Every MeshInstance3D is checked separately (the earlier probe stopped at the
## first one, which is why it reported 4.9 mm and cleared the model), and with all
## pose overrides cleared.
##
##   & $g --path <proj> -s probe_rest_all.gd mike

const MODELS := {
	"mike": "res://assets/people/mike_fixed.glb",
	"hopper": "res://assets/people/eric.glb",
	"carla": "res://assets/people/carla.glb",
	"eleven": "res://assets/people/claudia.glb",
}

var _who := "mike"


func _initialize() -> void:
	if OS.get_cmdline_user_args().size() > 0:
		_who = String(OS.get_cmdline_user_args()[0])
	await _run()
	quit()


func _run() -> void:
	var rig_script: GDScript = load("res://scripts/rig.gd")
	var rig: Node3D = rig_script.new()
	get_root().add_child(rig)
	if not rig.call("build", _who):
		print("build failed")
		quit()
		return
	for i in 6:
		await process_frame
	var sk: Skeleton3D = rig.get("skel")
	# Clear every override so the skeleton is at its rest pose and nothing else.
	for b in sk.get_bone_count():
		sk.set_bone_global_pose_override(b, Transform3D(), 0.0, false)
		sk.set_bone_pose_position(b, sk.get_bone_rest(b).origin)
		sk.set_bone_pose_rotation(b, sk.get_bone_rest(b).basis.get_rotation_quaternion())
		sk.set_bone_pose_scale(b, sk.get_bone_rest(b).basis.get_scale())
	print("=== %s  bones=%d" % [_who, sk.get_bone_count()])
	var meshes: Array = []
	rig.call("_collect_meshes", rig.get("model"), meshes)
	print("  mesh instances: %d" % meshes.size())
	var gi := 0
	for mi in meshes:
		var m: MeshInstance3D = mi
		if m.mesh == null:
			continue
		var arr: Array = m.mesh.surface_get_arrays(0)
		var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
		if verts.size() == 0:
			continue
		var label := "%s[%d] %s verts=%d surfaces=%d skin=%s" % [
			m.name, gi, String(m.mesh.resource_path), verts.size(),
			m.mesh.get_surface_count(),
			"yes(%d binds)" % m.skin.get_bind_count() if m.skin else "NO"]
		gi += 1
		if m.skin == null:
			print("  " + label)
			continue
		var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
		var weights: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
		if bones.size() < verts.size() * 4:
			print("  " + label + "  NO BONES ARRAY")
			continue
		var worst := 0.0
		var worst_v := Vector3.ZERO
		var worst_bone := ""
		var nbad := 0
		var nb := m.skin.get_bind_count()
		for v in verts.size():
			var p := Vector3.ZERO
			var ws := 0.0
			var dom := -1
			var dw := 0.0
			for k in 4:
				var o := v * 4 + k
				var bi := int(bones[o])
				var w := float(weights[o])
				if w <= 0.0:
					continue
				ws += w
				if bi < 0 or bi >= nb:
					continue
				if w > dw:
					dw = w
					dom = bi
				p += (sk.get_bone_global_rest(bi) * m.skin.get_bind_pose(bi)) \
					* verts[v] * w
			if ws > 1e-4:
				p /= ws
			var d := p.distance_to(verts[v])
			if d > worst:
				worst = d
				worst_v = verts[v]
				worst_bone = String(m.skin.get_bind_name(dom)) if dom >= 0 else "?"
			if d > 0.05:
				nbad += 1
		print("  %s  binds=%d  max displacement %.4f m at %s (bone %s)  verts>0.05m: %d" % [
			label, nb, worst, _str(worst_v), worst_bone, nbad])
	quit()


func _str(v: Vector3) -> String:
	return "(%.3f %.3f %.3f)" % [v.x, v.y, v.z]