extends SceneTree
## Record which shot kind is live on each line of a real conversation.
##
## The Director needs a player (for the hero's name and position), a world to
## parent the listener into, a camera, and a HUD. The first version of this probe
## left the HUD out, so `_show_line` threw on `show_subtitle` before it ever
## reached the shot-picking code, and the probe reported a single "wide" — a true
## report of a broken probe, not of the camera. Stub the HUD and record again.

func _initialize() -> void:
	var world := Node3D.new()
	get_root().add_child(world)
	var rig := Rig.new()
	world.add_child(rig)
	rig.build("hopper")

	var player := Player.new()
	player.rig = rig
	world.add_child(player)

	var cam := Camera3D.new()
	world.add_child(cam)

	# Minimal HUD stand-in: the Director calls three methods on it.
	var hud := Hud.new()
	world.add_child(hud)

	var d := Director.new()
	d.player = player
	d.world = world
	d.rig = rig
	d.camera = cam
	d.hud = hud
	world.add_child(d)

	var lines := [
		{"who": "霍普", "text": "所有人都别动，我们得先弄清楚这是什么。"},
		{"who": "十一", "text": "它在墙里面，我感觉得到。"},
		{"who": "霍普", "text": "墙里？你确定不是水管的声音？"},
		{"who": "麦克", "text": "我什么都没听见。"},
		{"who": "十一", "text": "因为它还没出来。"},
		{"who": "霍普", "text": "好吧，那就当它存在。手电都打开。"},
		{"who": "麦克", "text": "我的电池没电了。"},
		{"who": "霍普", "text": "那就站在我后面。"},
	]
	d.run_scene({"id": "probe", "scene": lines, "title": "probe",
		"marker": {"x": 0, "z": 2}}, rig)
	var kinds: Array = []
	var seen_at: Array = []
	for i in 120:
		d._process(0.20)
		if not d.active:
			break
		var k := String(d._shot_kind)
		if kinds.is_empty() or kinds[kinds.size() - 1] != k:
			kinds.append(k)
			seen_at.append(d._index)
	print("shot sequence: %s  (at lines %s)" % [str(kinds), str(seen_at)])
	print("lines played: %d / %d" % [d._index, lines.size()])
	quit()