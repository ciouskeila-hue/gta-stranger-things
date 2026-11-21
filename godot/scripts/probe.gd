extends SceneTree
## Imports the person/tree GLBs and prints what the engine actually got:
## bone names, rest transforms, mesh heights, material/alpha state.
## Facts from here drive actor.gd and world_builder.gd.

const MODELS := [
	"res://assets/people/mike_real.glb",
	"res://assets/people/mike.glb",
	"res://assets/people/eric.glb",
	"res://assets/people/claudia.glb",
	"res://assets/people/carla.glb",
	"res://assets/trees/fir_tree.glb",
	"res://assets/trees/tree_broad.glb",
]


func _initialize() -> void:
	for path in MODELS:
		if not ResourceLoader.exists(path):
			print("MISSING ", path)
			continue
		var ps: PackedScene = load(path)
		if ps == null:
			print("LOAD-FAIL ", path)
			continue
		var root: Node = ps.instantiate()
		print("\n=== ", path)
		var skels: Array = []
		var meshes: Array = []
		_collect(root, skels, meshes)
		for sk in skels:
			print("  skeleton '%s' bones=%d" % [sk.name, sk.get_bone_count()])
			var names: PackedStringArray = []
			for i in sk.get_bone_count():
				names.append(sk.get_bone_name(i))
			print("    bones: ", ", ".join(names))
			for i in sk.get_bone_count():
				var n: String = sk.get_bone_name(i)
				if n.to_lower() in ["head", "neck", "hip", "hips", "spine_01", "upperarm_r", "upperarm_l"]:
					print("    %s rest_pos=%s rest_basis=%s" % [n,
						sk.get_bone_rest(i).origin,
						sk.get_bone_rest(i).basis.get_rotation_quaternion()])
		for mi in meshes:
			var aabb: AABB = mi.get_aabb()
			var mat_desc := "-"
			if mi.mesh and mi.mesh.get_surface_count() > 0:
				var m = mi.mesh.surface_get_material(0)
				if m is StandardMaterial3D:
					mat_desc = "albedo_tex=%s alpha=%d" % [
						"yes" if m.albedo_texture else "no", m.transparency]
			print("  mesh '%s' aabb=%s surfaces=%d skin=%s mat=%s" % [
				mi.name, aabb, mi.mesh.get_surface_count() if mi.mesh else 0,
				"yes" if mi.skin else "no", mat_desc])
		root.free()
	quit()


func _collect(n: Node, skels: Array, meshes: Array) -> void:
	if n is Skeleton3D:
		skels.append(n)
	elif n is MeshInstance3D:
		meshes.append(n)
	for c in n.get_children():
		_collect(c, skels, meshes)