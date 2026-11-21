extends SceneTree
## Dump every bone name on every shipped rig, plus what the humanoid standard
## currently maps. This is the ground truth the animation code must survive.

const PATHS := {
	"mike": "res://assets/people/mike_fixed.glb",
	"hopper": "res://assets/people/eric.glb",
	"eleven": "res://assets/people/claudia.glb",
	"carla": "res://assets/people/carla.glb",
	"soldier": "res://assets/enemies/soldier.glb",
	"demogorgon": "res://assets/enemies/demogorgon.glb",
}


func _find_skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n as Skeleton3D
	for c in n.get_children():
		var r := _find_skel(c)
		if r != null:
			return r
	return null


func _initialize() -> void:
	for id in PATHS.keys():
		var ps: PackedScene = load(String(PATHS[id]))
		if ps == null:
			print("%s: MISSING" % id)
			continue
		var root: Node = ps.instantiate()
		var sk := _find_skel(root)
		if sk == null:
			print("%s: no skeleton" % id)
			root.free()
			continue
		var names: Array = []
		for i in sk.get_bone_count():
			names.append(String(sk.get_bone_name(i)))
		print("=== %s  bones=%d ===" % [id, names.size()])
		print("   %s" % str(names))
		var res := Humanoid.resolve(sk)
		print("   mapped=%d/%d" % [res.size(), Humanoid.profile().bone_size])
		var missing: Array = []
		for slot in Humanoid.ALIASES.keys():
			if not res.has(slot):
				missing.append(String(slot))
		print("   unmapped slots: %s" % str(missing))
		root.free()
	quit()