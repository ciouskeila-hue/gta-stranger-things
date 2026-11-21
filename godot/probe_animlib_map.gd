extends SceneTree
## Asks the project's own Humanoid mapping how many of the standard's 56 slots
## each downloaded library actually fills. This is the number that decides which
## library is worth wiring up: an animation set whose skeleton maps 40/56 can be
## retargeted by Godot's own BoneMap with no per-clip editing, one that maps 20/56
## silently animates half a body.
##
##   & $g --path <proj> --headless -s probe_animlib_map.gd

const FILES := [
	"res://tmp_animlib/UAL2_Standard.glb",
	"res://tmp_animlib/Rig_Medium_General.glb",
	"res://tmp_animlib/AnimationLibrary_Godot_Standard.gltf",
	"res://tmp_animlib/18_08.glb",
]


func _initialize() -> void:
	var extra := OS.get_environment("ANIMLIB_FILES")
	var list: Array = []
	if extra != "":
		list = Array(extra.split(",", false))
	else:
		list = Array(FILES)
	for path in list:
		var scene: PackedScene = load(path)
		if scene == null:
			print("FAIL load %s" % path)
			continue
		var inst: Node = scene.instantiate()
		var skel := _find_skel(inst)
		if skel == null:
			print("FAIL no Skeleton3D in %s" % path)
			inst.free()
			continue
		var slots := Humanoid.resolve(skel)
		var total: int = Humanoid.profile().bone_size
		var missing: Array = []
		for slot in Humanoid.ALIASES.keys():
			if not slots.has(slot):
				missing.append(String(slot))
		missing.sort()
		print("== %s" % path.get_file())
		print("   bones=%d  mapped=%d/%d  complete=%s" % [
			skel.get_bone_count(), slots.size(), total,
			str(slots.size() >= total)])
		print("   missing: %s" % ", ".join(PackedStringArray(missing)))
		# How many animation names survive the import, and what the importer named
		# the AnimationPlayer — the retarget step needs the clip list, not the file.
		var ap := _find_anim(inst)
		if ap == null:
			print("   no AnimationPlayer")
		else:
			var libs := (ap as AnimationPlayer).get_animation_library_list()
			var count := 0
			for l in libs:
				count += (ap as AnimationPlayer).get_animation_library(l).get_animation_list().size()
			print("   clips=%d  libraries=%d" % [count, libs.size()])
		inst.free()
	quit()


func _find_skel(n: Node) -> Skeleton3D:
	if n is Skeleton3D:
		return n
	for c in n.get_children():
		var r := _find_skel(c)
		if r != null:
			return r
	return null


func _find_anim(n: Node) -> AnimationPlayer:
	if n is AnimationPlayer:
		return n
	for c in n.get_children():
		var r := _find_anim(c)
		if r != null:
			return r
	return null