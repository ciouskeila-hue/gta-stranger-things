class_name SoundManager
extends Node
## 3A Audio & Sound Manager for Hawkins
## Handles procedural SFX, spatial 3D audio, weapon reports, footsteps, engine audio,
## and 80s Stranger Things analog synthesizer background music.

static var instance: SoundManager

const AUDIO_DIR := "res://assets/audio/"

var _sounds: Dictionary = {}
var _pool_players: Array[AudioStreamPlayer] = []
var _pool_idx := 0
var _bgm_player: AudioStreamPlayer
var _engine_player: AudioStreamPlayer
var _footstep_idx := 0


func _init() -> void:
	instance = self


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	_load_sound_bank()
	_init_pool()
	_init_bgm()
	_init_engine()


func _load_sound_bank() -> void:
	var keys: Array[String] = [
		"gun_revolver", "gun_shotgun", "gun_rifle", "gun_empty", "gun_reload",
		"footstep_pavement_1", "footstep_pavement_2",
		"footstep_grass_1", "footstep_grass_2",
		"car_engine_loop", "car_screech",
		"creature_roar", "stranger_theme_synth"
	]
	for k in keys:
		var path: String = AUDIO_DIR + k + ".wav"
		if ResourceLoader.exists(path):
			var stream := load(path) as AudioStream
			if stream:
				if k in ["car_engine_loop", "stranger_theme_synth"] and stream is AudioStreamWAV:
					(stream as AudioStreamWAV).loop_mode = AudioStreamWAV.LOOP_FORWARD
				_sounds[k] = stream


func _init_pool() -> void:
	# Pre-allocate 12 audio stream players for concurrent sound effects
	for i in 12:
		var asp := AudioStreamPlayer.new()
		asp.bus = "Master"
		add_child(asp)
		_pool_players.append(asp)


func _init_bgm() -> void:
	_bgm_player = AudioStreamPlayer.new()
	_bgm_player.bus = "Master"
	_bgm_player.volume_db = -12.0 # Atmospheric background volume
	add_child(_bgm_player)
	if _sounds.has("stranger_theme_synth"):
		_bgm_player.stream = _sounds["stranger_theme_synth"]
		_bgm_player.play()


func _init_engine() -> void:
	_engine_player = AudioStreamPlayer.new()
	_engine_player.bus = "Master"
	_engine_player.volume_db = -80.0
	add_child(_engine_player)
	if _sounds.has("car_engine_loop"):
		_engine_player.stream = _sounds["car_engine_loop"]
		_engine_player.play()


func play_sfx(name: String, vol_db: float = 0.0, pitch_var: float = 0.05) -> void:
	if not _sounds.has(name) or _pool_players.is_empty():
		return
	var asp: AudioStreamPlayer = _pool_players[_pool_idx]
	_pool_idx = (_pool_idx + 1) % _pool_players.size()
	asp.stream = _sounds[name]
	asp.volume_db = vol_db
	asp.pitch_scale = randf_range(1.0 - pitch_var, 1.0 + pitch_var)
	asp.play()


func play_gun(weapon_id: String) -> void:
	match weapon_id:
		"revolver":
			play_sfx("gun_revolver", 1.5, 0.08)
		"shotgun":
			play_sfx("gun_shotgun", 2.5, 0.06)
		"rifle":
			play_sfx("gun_rifle", 2.0, 0.05)
		_:
			play_sfx("gun_revolver", 1.0, 0.05)


func play_empty() -> void:
	play_sfx("gun_empty", -2.0, 0.08)


func play_reload() -> void:
	play_sfx("gun_reload", 0.0, 0.05)


func play_footstep(concrete: bool = true) -> void:
	_footstep_idx = (_footstep_idx + 1) % 2 + 1
	var key: String
	if concrete:
		key = "footstep_pavement_" + str(_footstep_idx)
	else:
		key = "footstep_grass_" + str(_footstep_idx)
	play_sfx(key, -10.0, 0.12)


func play_screech() -> void:
	play_sfx("car_screech", -2.0, 0.08)


func play_roar() -> void:
	play_sfx("creature_roar", 3.0, 0.1)


func set_vehicle_speed(speed_kmh: float) -> void:
	if _engine_player == null:
		return
	if speed_kmh < 1.0:
		_engine_player.volume_db = -18.0
		_engine_player.pitch_scale = 0.85
	else:
		_engine_player.volume_db = clampf(-14.0 + (speed_kmh / 80.0) * 8.0, -14.0, -4.0)
		_engine_player.pitch_scale = clampf(0.85 + (speed_kmh / 90.0) * 1.15, 0.85, 2.0)


func stop_vehicle_audio() -> void:
	if _engine_player:
		_engine_player.volume_db = -80.0
