extends SceneTree

func _initialize() -> void:
	var wav := AudioStreamWAV.new()
	wav.format = AudioStreamWAV.FORMAT_16_BITS
	wav.mix_rate = 22050
	var b := PackedByteArray()
	b.resize(44100)
	wav.data = b
	print("[AUDIO TEST SUCCESS] length = ", wav.get_length(), " loop = ", wav.loop_mode)
	quit(0)
