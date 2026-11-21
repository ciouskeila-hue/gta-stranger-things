extends SceneTree
## What bodies are actually available in this project?
##
## Every character in the cast is one of three photogrammetry scans or the
## Tripo reconstruction, and NONE of them is a game character: the scans have 88
## bones with a proper finger rig but their rest pose is a relaxed A-pose and
## their hands are rigid, and mike's hands are sculpted inside his jacket
## pockets so his arm cannot move without tearing the jacket. The animation
## library ships with a skeleton of its own — if that skeleton has a real body
## attached, it is the one model in the project that was built to be animated.
##
##   & $g --path <proj> -s probe_bodies.gd

const CANDIDATES := [
	"res://assets/anim/ual2.glb",
	"res://assets/anim/uallib.gltf",
	"res://assets/anim/shooterl.res",
]


func _initialize() -> void:
	await _run()
	quit()


func _run() -> void:
	for p in CANDIDATES:
		var path := String(p)
		if not ResourceLoader.exists(path):
			print("%s  MISSING" % path)
			continue
		print("=== %s" % path)
		if path.ends_with(".res"):
			var r: Resource = load(path)
			print("  loaded %s type=%s" % [str(r), r.get_class()])
			if r is AnimationLibrary:
				var lib: AnimationLibrary = r
				print("  animations=%d" % lib.get_animation_list().size())
				for nm in lib.get_animation_list():
					var a: Animation = lib.get_animation(nm)
					print("    %-28s len=%.3f tracks=%d" % [
						String(nm), a.length, a.get_track_count()])
			continue
		var ps := load(path) as PackedScene
		if ps == null:
			print("  not a PackedScene")
			continue
		var inst: Node3D = ps.instantiate()
		get_root().add_child(inst)
		var sk := _skel(inst)
		var meshes: Array = []
		_collect(inst, meshes)
		print("  nodes: skeleton=%s meshes=%d" % [
			("none" if sk == null else "%d bones" % sk.get_bone_count()),
			meshes.size()])
		if sk != null:
			print("  coverage=%s" % Humanoid.coverage(sk))
			var plan := Humanoid.curl_plan(sk)
			print("  curl sides=%s" % str(plan.keys()))
			var nm_list: Array = []
			for i in sk.get_bone_count():
				nm_list.append(sk.get_bone_name(i))
			print("  bones: %s" % ", ".join(nm_list.slice(0, 40)))
		for mi in meshes:
			var m: MeshInstance3D = mi
			if m.mesh == null:
				continue
			var tris := 0
			for s in m.mesh.get_surface_count():
				var arr: Array = m.mesh.surface_get_arrays(s)
				var idx = arr[Mesh.ARRAY_INDEX]
				tris += (idx.size() / 3) if idx != null else 0
			var b := m.global_transform * m.get_aabb()
			print("  mesh '%s' tris=%d skin=%s aabb y=%.2f..%.2f x=%.2f..%.2f" % [
				m.name, tris, "none" if m.skin == null else str(m.skin.get_bind_count()),
				b.position.y, b.end.y, b.position.x, b.end.x])
		for c in inst.find_children("*", "AnimationPlayer", true, false):
			var ap: AnimationPlayer = c
			print("  AnimationPlayer '%s' anims=%s" % [ap.name,
				str(ap.get_animation_list())])
		inst.queue_free()
	quit()


func _skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _skel(c)
		if r != null:
			return r
	return null


func _collect(n: Node, out: Array) -> void:
	if n is MeshInstance3D:
		out.append(n)
	for c in n.get_children():
		_collect(c, out)