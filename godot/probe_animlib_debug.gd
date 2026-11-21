extends SceneTree
## Prints what the import actually produced for each library file: the resource
## type, the scene root, the AnimationPlayer's libraries and the exact clip names.
## The Clip names matter because Godot namespaces imported GLB animations.

func _initialize() -> void:
	for path in ["res://assets/anim/ual2.glb", "res://assets/anim/uallib.gltf"]:
		print("== %s exists=%s" % [path, str(ResourceLoader.exists(path))])
		var ps = load(path)
		print("   type=%s" % ("null" if ps == null else ps.get_class()))
		if ps == null:
			continue
		if not (ps is PackedScene):
			print("   NOT a PackedScene")
			continue
		var inst: Node = (ps as PackedScene).instantiate()
		print("   root=%s (%s)" % [inst.name, inst.get_class()])
		var ap := _find_player(inst)
		if ap == null:
			print("   no AnimationPlayer")
		else:
			for lname in ap.get_animation_library_list():
				var lib := ap.get_animation_library(lname)
				print("   library '%s' clips=%d" % [lname, lib.get_animation_list().size()])
				var shown := 0
				for n in lib.get_animation_list():
					print("      %s" % n)
					shown += 1
					if shown >= 6:
						break
		inst.free()
	quit()


func _find_player(n: Node) -> AnimationPlayer:
	if n is AnimationPlayer:
		return n as AnimationPlayer
	for c in n.get_children():
		var r := _find_player(c)
		if r != null:
			return r
	return null