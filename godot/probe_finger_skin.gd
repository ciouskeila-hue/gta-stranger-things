extends SceneTree
## Do the finger bones actually own any skin?
##
## Curling a bone that no vertex is bound to moves the skeleton and nothing else
## — the two hand close-ups were pixel-identical, which is exactly that symptom.
## This counts, per bone, how many vertices carry weight.

const RIGS := {
	"hopper": "res://assets/people/eric.glb",
	"eleven": "res://assets/people/claudia.glb",
}


func _initialize() -> void:
	for id in RIGS.keys():
		var art := (load(RIGS[id]) as PackedScene).instantiate() as Node3D
		get_root().add_child(art)
		var skel := _skel(art)
		var mi := _mesh(art)
		if skel == null or mi == null or mi.skin == null:
			print("%s: nothing to inspect" % id)
			art.queue_free()
			continue
		var skin := mi.skin
		# bind index -> bone name
		var names: Array[String] = []
		for b in skin.get_bind_count():
			names.append(String(skin.get_bind_name(b)))
		print("=== %s  skeleton=%d bones  skin=%d binds  mesh=%s" % [
			id, skel.get_bone_count(), skin.get_bind_count(),
			mi.mesh.resource_name if mi.mesh else "?"])
		var counts := {}
		for n in names:
			counts[n] = 0
		var arr := mi.mesh.surface_get_arrays(0)
		var bones: PackedInt32Array = arr[Mesh.ARRAY_BONES]
		var weights: PackedFloat32Array = arr[Mesh.ARRAY_WEIGHTS]
		var verts: PackedVector3Array = arr[Mesh.ARRAY_VERTEX]
		print("   surface0 verts=%d bones=%d weights=%d" % [
			verts.size(), bones.size(), weights.size()])
		for vi in verts.size():
			for k in 4:
				var bi := bones[vi * 4 + k]
				var w := weights[vi * 4 + k]
				if w > 0.0005 and bi >= 0 and bi < names.size():
					counts[names[bi]] = int(counts[names[bi]]) + 1
		var watch := ["hand_l", "hand_r", "index_01_l", "index_02_l", "index_03_l",
			"thumb_01_l", "thumb_02_l", "thumb_03_l", "pinky_01_l", "pinky_03_l",
			"middle_01_r", "middle_03_r", "ring_01_r", "lowerarm_l", "upperarm_l"]
		for n in watch:
			print("   %-12s verts=%d" % [n, int(counts.get(n, -1))])
		art.queue_free()
	quit()


func _skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _skel(c)
		if r:
			return r
	return null


func _mesh(n: Node) -> MeshInstance3D:
	if n is MeshInstance3D:
		return n
	for c in n.get_children():
		var r := _mesh(c)
		if r:
			return r
	return null