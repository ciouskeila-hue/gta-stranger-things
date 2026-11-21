extends SceneTree
## Second probe: facing direction, bone frames, per-surface material colours,
## and the head-weighted vertex bounds used to place a mouth.
##
## Facing is not guessable from bone names alone — the scans bind with a 90°
## Y rotation on `hip`, so a naive reading of local axes points sideways. The
## eye bones settle it when present; otherwise the head-region vertex centroid
## against the skull box does.

const MODELS := [
	"res://assets/people/mike_real.glb",
	"res://assets/people/mike.glb",
	"res://assets/people/eric.glb",
]

const WATCH := ["hip", "hips", "spine_01", "spine", "chest", "neck", "head",
	"jaw", "eye_l", "eye_r", "mouth_l", "mouth_r",
	"upperarm_l", "upperarm_r", "armL", "armR", "lowerarm_l", "lowerarm_r",
	"forearmL", "forearmR", "hand_l", "hand_r",
	"foot_l", "foot_r", "footL", "footR", "ball_l", "ball_r"]


func _initialize() -> void:
	for path in MODELS:
		var ps: PackedScene = load(path)
		if ps == null:
			print("LOAD-FAIL ", path)
			continue
		var root: Node = ps.instantiate()
		print("\n=== ", path)
		var skels: Array = []
		var meshes: Array = []
		_collect(root, skels, meshes)
		var sk: Skeleton3D = skels[0]
		for n in WATCH:
			var i := sk.find_bone(n)
			if i < 0:
				continue
			print("  %-12s global_pos=%s" % [n, sk.global_transform * sk.get_bone_global_pose(i).origin])

		# facing from the eyes, when the rig has them
		var el := sk.find_bone("eye_l")
		var er := sk.find_bone("eye_r")
		var hi := sk.find_bone("head")
		if el >= 0 and er >= 0 and hi >= 0:
			var e_l: Vector3 = sk.global_transform * sk.get_bone_global_pose(el).origin
			var e_r: Vector3 = sk.global_transform * sk.get_bone_global_pose(er).origin
			var h: Vector3 = sk.global_transform * sk.get_bone_global_pose(hi).origin
			var mid := (e_l + e_r) * 0.5
			var fwd := (mid - h)
			fwd.y = 0
			print("  eye-mid minus head = %s  => facing %s" % [mid - h, fwd.normalized()])

		for mi in meshes:
			if mi.mesh == null:
				continue
			print("  mesh '%s' surfaces=%d skin=%s aabb=%s" % [
				mi.name, mi.mesh.get_surface_count(), "yes" if mi.skin else "no", mi.get_aabb()])
			for s in mi.mesh.get_surface_count():
				var m = mi.mesh.surface_get_material(s)
				if m is StandardMaterial3D:
					print("      surf%d albedo=%s tex=%s vcol=%d" % [s, m.albedo_color,
						"yes" if m.albedo_texture else "no", m.vertex_color_use_as_albedo])
		root.free()
	quit()


func _collect(n: Node, skels: Array, meshes: Array) -> void:
	if n is Skeleton3D:
		skels.append(n)
	elif n is MeshInstance3D:
		meshes.append(n)
	for c in n.get_children():
		_collect(c, skels, meshes)