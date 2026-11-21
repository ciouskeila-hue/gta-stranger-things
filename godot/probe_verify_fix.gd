extends SceneTree
## Score the skin repair: render each rig with the rig.gd fixes in place, and
## re-measure the deformation the same way probe_tear did, so "fixed" is a
## smaller number and not a nicer-looking screenshot.
##
##   & $g --path <proj> -s probe_verify_fix.gd

const OUT := "res://shots/verify"
const IDS := ["mike", "hopper", "eleven", "carla"]

var _main: Node3D


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	DirAccess.make_dir_recursive_absolute(ProjectSettings.globalize_path(OUT))
	var vp := SubViewport.new()
	vp.size = Vector2i(420, 720)
	vp.render_target_update_mode = SubViewport.UPDATE_ALWAYS
	vp.own_world_3d = true
	get_root().add_child(vp)
	_main = (load("res://scenes/main.tscn") as PackedScene).instantiate()
	vp.add_child(_main)
	for i in 40:
		await process_frame
	_main.call("freeze_quality", 0.9, 2)
	if bool(_main.get("night")):
		_main.call("_toggle_night")
	var hud = _main.get("hud")
	if hud != null:
		hud.visible = false
	var cam: Camera3D = _main.get("camera") as Camera3D
	cam.set_meta("locked", true)
	cam.fov = 34.0
	cam.near = 0.02

	for id in IDS:
		if String(_main.player.rig.rig_id) != id:
			_main.call("_swap_hero", id)
			for i in 30:
				await process_frame
		var rig: Node3D = _main.player.rig
		for i in 45:
			await process_frame
		_score(id, rig)
		var feet := rig.global_position
		var fwd: Vector3 = rig.skel.global_transform.basis.z
		fwd.y = 0.0
		fwd = fwd.normalized()
		for bearing in [["front", 0.0], ["q34", 0.75], ["side", 1.5708], ["back", 3.1416]]:
			var a := float(bearing[1])
			var dir := fwd.rotated(Vector3.UP, a)
			cam.global_position = feet + dir * 3.0 + Vector3(0, 1.0, 0)
			cam.look_at(feet + Vector3(0, 0.9, 0), Vector3.UP)
			await RenderingServer.frame_post_draw
			await RenderingServer.frame_post_draw
			var img: Image = vp.get_texture().get_image()
			if img:
				img.save_png(ProjectSettings.globalize_path(
					OUT.path_join("%s_%s.png" % [id, String(bearing[0])])))
	quit()


## The TEAR metric: how far does the mesh between two ADJACENT vertices stretch?
##
## "Vertices that moved" is the wrong number and was misleading for four probe
## rounds: a hand swinging to a grip legitimately moves every vertex on it, and
## the count barely changed when the weights were repaired (751 -> 699 on mike)
## because the repair was never the thing being measured. A tear is a LOCAL
## stretch: two vertices that shared an edge at bind time end up far apart. So
## every unique edge is scored by `|posed_a - posed_b| / |rest_a - rest_b|`, and
## a ratio much above 2 is a sheet of skin pulled across the model.
func _score(id: String, rig: Node3D) -> void:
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
		if nv == 0:
			continue
		var rest_pos := PackedVector3Array()
		var pose_pos := PackedVector3Array()
		rest_pos.resize(nv)
		pose_pos.resize(nv)
		for v in nv:
			var rest := Vector3.ZERO
			var posed := Vector3.ZERO
			var wsum := 0.0
			for k in 4:
				var o := v * 4 + k
				if o >= bones.size():
					break
				var bi := int(bones[o])
				var w := float(weights[o])
				if w <= 0.0 or bi < 0 or bi >= sk.get_bone_count() \
						or bi >= m.skin.get_bind_count():
					continue
				wsum += w
				var bind := m.skin.get_bind_pose(bi)
				rest += (sk.get_bone_global_rest(bi) * bind) * verts[v] * w
				posed += (sk.get_bone_global_pose(bi) * bind) * verts[v] * w
			if wsum > 1e-4:
				rest /= wsum
				posed /= wsum
			rest_pos[v] = rest
			pose_pos[v] = posed
		var torn := 0
		var edges := 0
		var worst := 0.0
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
				var r := rest_pos[a].distance_to(rest_pos[b])
				if r < 1e-4:
					continue
				var p := pose_pos[a].distance_to(pose_pos[b])
				var ratio := p / r
				if ratio > 2.0:
					torn += 1
					if ratio > worst:
						worst = ratio
			i += 3
		print("=== %s  edges torn (>2x): %d/%d  worst stretch %.1fx" % [
			id, torn, edges, worst])


func _collect(n: Node, out: Array) -> void:
	if n is MeshInstance3D:
		out.append(n)
	for c in n.get_children():
		_collect(c, out)