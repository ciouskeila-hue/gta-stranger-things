extends SceneTree
## Narrows down why AnimLib.load_library("uallib") returns null while loading the
## same path directly works. Prints each step rather than guessing.

func _initialize() -> void:
	var short := "uallib"
	var glb := AnimLib.LIB_DIR + short + ".glb"
	var gltf := AnimLib.LIB_DIR + short + ".gltf"
	var res := AnimLib.LIB_DIR + short + ".res"
	print("LIB_DIR=%s" % AnimLib.LIB_DIR)
	print("glb exists=%s  gltf exists=%s  res exists=%s" % [
		str(ResourceLoader.exists(glb)), str(ResourceLoader.exists(gltf)),
		str(ResourceLoader.exists(res))])
	var direct = load(gltf)
	print("load(gltf)=%s" % ("null" if direct == null else direct.get_class()))
	var lib := AnimLib.load_library(short)
	print("AnimLib.load_library=%s" % ("null" if lib == null else str(lib.get_animation_list().size())))
	quit()