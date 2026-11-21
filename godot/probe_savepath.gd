extends SceneTree
## Print what the isolation check sees, so "the harness cannot touch the real
## save" is a measurement rather than an assumption.

func _initialize() -> void:
	print("cmdline_args=" + str(OS.get_cmdline_args()))
	print("user_args=" + str(OS.get_cmdline_user_args()))
	var s := Story.new()
	print("save_path=" + s.save_path)
	s.free()
	quit()
