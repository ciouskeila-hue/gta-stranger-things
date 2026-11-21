extends SceneTree
## Decisive orientation probe: where do the skull and petals actually sit in
## Godot's own space after import? gui/glTF axis conventions have bitten this
## project twice, so this asks the engine rather than reasoning about the file.

const ART := "res://assets/enemies/demogorgon.glb"


func _initialize() -> void:
	var ps := load(ART) as PackedScene
	var root := ps.instantiate()
	get_root().add_child(root)
	await process_frame
	var skel := _find(root)
	var xf := Transform3D.IDENTITY
	if skel:
		xf = skel.global_transform
	_walk(root, xf)
	quit()


func _find(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _find(c)
		if r:
			return r
	return null


func _walk(n: Node, _xf: Transform3D) -> void:
	if n is MeshInstance3D:
		var mi := n as MeshInstance3D
		var ab := mi.get_aabb()
		var c := ab.get_center()
		# Report only the parts that name a direction.
		var nm := String(mi.name)
		if nm in ["Skull", "Throat", "Jaw", "Petal_0", "Petal_2", "Torso", "Claws_l"]:
			print("%-10s aabb centre z=%7.3f  size=%s" % [nm, c.z,
				str(ab.size.snapped(Vector3(0.01, 0.01, 0.01)))])
	for c in n.get_children():
		_walk(c, _xf)