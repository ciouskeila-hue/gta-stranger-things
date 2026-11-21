class_name Hud
extends CanvasLayer
## In-game overlay: objective tracker, subtitle band, hero card, mission counter,
## and the full-screen map.
##
## Chinese text needs a font with CJK glyphs; Godot's default font has none, so
## the labels that show Chinese use a font loaded from the system when one can
## be found, and fall back to the bundled default otherwise. Text is built with
## Label + a StyleBox panel rather than RichTextLabel, because BBCode escaping
## of Chinese punctuation is one more thing to get wrong.

var objective_label: Label
var subtitle_name: Label
var subtitle_text: Label
var subtitle_panel: PanelContainer
var hero_label: Label
var counter_label: Label
var map_root: Control
var map_canvas: Control
var toast: Label
var _toast_time := 0.0

## Weapon readout, bottom right above the minimap, and the health bar under it.
var ammo_label: Label
var weapon_label: Label
var crosshair: Control
var health_root: Control
var _hp_bar: ColorRect
var _hp_width := 236.0
var _hp_shown := 100.0
var _weapon_visible := true

var _font: Font


func _ready() -> void:
	layer = 10
	_font = _find_cjk_font()

	# --- objective tracker, top left ---
	var track := _panel(Rect2(24, 22, 470, 96))
	add_child(track)
	var tv := VBoxContainer.new()
	tv.add_theme_constant_override("separation", 2)
	track.add_child(tv)
	objective_label = _label("", 20, Color(0.96, 0.94, 0.86))
	tv.add_child(objective_label)

	# --- hero + counter, top right ---
	var info := _panel(Rect2(0, 0, 300, 74))
	info.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	info.position = Vector2(-324, 22)
	info.custom_minimum_size = Vector2(300, 74)
	add_child(info)
	var iv := VBoxContainer.new()
	iv.alignment = BoxContainer.ALIGNMENT_END
	info.add_child(iv)
	hero_label = _label("", 19, Color(0.85, 0.93, 1.0))
	hero_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	iv.add_child(hero_label)
	counter_label = _label("", 15, Color(0.78, 0.80, 0.78))
	counter_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	iv.add_child(counter_label)

	# --- subtitles, bottom centre ---
	# -176 sat the band across the speaker's waist in every conversation shot:
	# measured on m13, the panel covered from 0.62 to 0.40 of frame height, which
	# is exactly where a person's hands and belt are. -96 keeps it on the bottom
	# sixth, clear of the body, and still well clear of the ammo card on the right.
	subtitle_panel = PanelContainer.new()
	subtitle_panel.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	subtitle_panel.position = Vector2(-430, -96)
	subtitle_panel.custom_minimum_size = Vector2(860, 0)
	subtitle_panel.visible = false
	add_child(subtitle_panel)
	var sv := VBoxContainer.new()
	sv.add_theme_constant_override("separation", 4)
	subtitle_panel.add_child(sv)
	subtitle_name = _label("", 18, Color(1.0, 0.83, 0.55))
	subtitle_name.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	sv.add_child(subtitle_name)
	subtitle_text = _label("", 25, Color(0.97, 0.97, 0.95))
	subtitle_text.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	subtitle_text.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	sv.add_child(subtitle_text)

	# --- toast, under the tracker ---
	toast = _label("", 17, Color(0.86, 0.92, 0.78))
	toast.position = Vector2(26, 126)
	toast.visible = false
	add_child(toast)

	# --- minimap, bottom right (M toggles); built before the map so the
	# full-screen map overlay draws over it, as the browser's does ---
	var mm_scene: PackedScene = load("res://scenes/minimap.tscn") as PackedScene
	if mm_scene:
		var mm: Control = mm_scene.instantiate() as Control
		add_child(mm)

	_build_map()
	_build_combat_hud()


func _find_cjk_font() -> Font:
	# Windows ships Microsoft YaHei; without a CJK font every Chinese glyph
	# renders as a box, so this is not optional.
	var candidates := [
		"C:/Windows/Fonts/msyh.ttc", "C:/Windows/Fonts/msyhbd.ttc",
		"C:/Windows/Fonts/simhei.ttf", "C:/Windows/Fonts/simsun.ttc",
	]
	for path in candidates:
		if FileAccess.file_exists(path):
			var f := FontFile.new()
			f.load_dynamic_font(path)
			f.antialiasing = TextServer.FONT_ANTIALIASING_GRAY
			f.subpixel_positioning = TextServer.SUBPIXEL_POSITIONING_AUTO
			return f
	return null


func _label(text: String, size: int, color: Color) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	l.add_theme_color_override("font_shadow_color", Color(0, 0, 0, 0.85))
	l.add_theme_constant_override("shadow_offset_x", 2)
	l.add_theme_constant_override("shadow_offset_y", 2)
	if _font:
		l.add_theme_font_override("font", _font)
	return l


func _panel(rect: Rect2) -> PanelContainer:
	var p := PanelContainer.new()
	p.position = rect.position
	p.custom_minimum_size = rect.size
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(0.04, 0.06, 0.09, 0.72)
	sb.set_corner_radius_all(8)
	sb.content_margin_left = 14
	sb.content_margin_right = 14
	sb.content_margin_top = 10
	sb.content_margin_bottom = 10
	sb.border_width_left = 3
	sb.border_color = Color(0.92, 0.72, 0.34, 0.85)
	p.add_theme_stylebox_override("panel", sb)
	return p


func set_objective(title: String, detail: String) -> void:
	objective_label.text = title + "\n" + detail


func set_hero(name: String, color: Color) -> void:
	hero_label.text = name
	hero_label.add_theme_color_override("font_color", color)


func set_counter(done: int, total: int) -> void:
	counter_label.text = "任务 %d / %d" % [done, total]


func show_subtitle(speaker: String, text: String) -> void:
	subtitle_panel.visible = true
	subtitle_name.text = speaker
	subtitle_text.text = text


func hide_subtitle() -> void:
	subtitle_panel.visible = false


func flash(msg: String, seconds := 2.6) -> void:
	toast.text = msg
	toast.visible = true
	_toast_time = seconds


# ---------------------------------------------------------------------------
#  Combat HUD: ammo, weapon name, crosshair, health
# ---------------------------------------------------------------------------

func _build_combat_hud() -> void:
	# Crosshair: a four-tick reticle drawn by _draw_crosshair, centred. A single
	# dot is lost against the road; four ticks with a gap read at any backdrop.
	crosshair = Control.new()
	crosshair.set_anchors_preset(Control.PRESET_CENTER)
	crosshair.custom_minimum_size = Vector2(40, 40)
	crosshair.position = Vector2(-20, -20)
	crosshair.mouse_filter = Control.MOUSE_FILTER_IGNORE
	crosshair.draw.connect(_draw_crosshair)
	add_child(crosshair)

	# Ammo card, bottom right, sitting above the minimap.
	var box := _panel(Rect2(0, 0, 260, 82))
	box.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	box.position = Vector2(-284, -300)
	box.custom_minimum_size = Vector2(260, 82)
	add_child(box)
	var bv := VBoxContainer.new()
	bv.alignment = BoxContainer.ALIGNMENT_END
	bv.add_theme_constant_override("separation", 0)
	box.add_child(bv)
	weapon_label = _label("", 16, Color(0.86, 0.90, 0.96))
	weapon_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	bv.add_child(weapon_label)
	ammo_label = _label("", 30, Color(1.0, 0.94, 0.80))
	ammo_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	bv.add_child(ammo_label)

	# Health bar, bottom centre-left: a 4 px rail with a filled portion, kept
	# flat-coloured rather than textured so it stays readable at any exposure.
	health_root = Control.new()
	health_root.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	health_root.position = Vector2(26, -74)
	health_root.custom_minimum_size = Vector2(_hp_width + 4, 22)
	health_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(health_root)
	var back := ColorRect.new()
	back.color = Color(0.03, 0.04, 0.05, 0.75)
	back.position = Vector2.ZERO
	back.size = Vector2(_hp_width + 4, 20)
	health_root.add_child(back)
	_hp_bar = ColorRect.new()
	_hp_bar.color = Color(0.82, 0.28, 0.24)
	_hp_bar.position = Vector2(2, 2)
	_hp_bar.size = Vector2(_hp_width, 16)
	health_root.add_child(_hp_bar)


func _draw_crosshair() -> void:
	var c := crosshair.size * 0.5
	var col := Color(0.94, 0.95, 0.92, 0.80)
	var gap := 6.0
	var arm := 9.0
	for d in [Vector2(1, 0), Vector2(-1, 0), Vector2(0, 1), Vector2(0, -1)]:
		crosshair.draw_line(c + d * gap, c + d * (gap + arm), col, 2.0)
	crosshair.draw_circle(c, 1.6, Color(0.94, 0.95, 0.92, 0.55))


func set_ammo(mag: int, reserve: int, reloading: bool) -> void:
	ammo_label.text = ("装填 " if reloading else "%d / %d" % [mag, reserve])
	ammo_label.add_theme_color_override("font_color",
		Color(1.0, 0.72, 0.30) if reloading else
		(Color(0.96, 0.44, 0.38) if mag == 0 else Color(1.0, 0.94, 0.80)))


func set_weapon_name(n: String) -> void:
	weapon_label.text = n


func set_health(hp: float, maxhp: float) -> void:
	var f := clampf(hp / maxf(maxhp, 0.001), 0.0, 1.0)
	# Ease the bar so a hit shows as a drop over a few frames rather than a pop.
	_hp_shown = lerpf(_hp_shown, f * _hp_width, 0.35)
	_hp_bar.size.x = _hp_shown
	_hp_bar.color = Color(0.82, 0.28, 0.24).lerp(Color(0.36, 0.72, 0.42), f)


func set_combat_visible(on: bool) -> void:
	_weapon_visible = on
	ammo_label.get_parent().get_parent().visible = on
	crosshair.visible = on
	health_root.visible = on


func _process(dt: float) -> void:
	if _toast_time > 0.0:
		_toast_time -= dt
		if _toast_time <= 0.0:
			toast.visible = false


# ---------------------------------------------------------------------------
#  Map
# ---------------------------------------------------------------------------

func _build_map() -> void:
	map_root = Control.new()
	map_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	map_root.visible = false
	map_root.mouse_filter = Control.MOUSE_FILTER_STOP
	add_child(map_root)

	var dim := ColorRect.new()
	dim.color = Color(0.02, 0.03, 0.05, 0.88)
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	map_root.add_child(dim)

	map_canvas = Control.new()
	map_canvas.set_anchors_preset(Control.PRESET_CENTER)
	map_canvas.custom_minimum_size = Vector2(1200, 686)
	map_canvas.position = Vector2(-600, -343)
	map_canvas.draw.connect(_draw_map)
	map_root.add_child(map_canvas)


func toggle_map() -> bool:
	map_root.visible = not map_root.visible
	return map_root.visible


var _map_missions: Array = []
var _map_player := Vector3.ZERO
var _map_world := Vector2(672, 384)
var _map_texture: Texture2D


func set_map_data(missions: Array, player_pos: Vector3, world: Vector2, tex: Texture2D) -> void:
	_map_missions = missions
	_map_player = player_pos
	_map_world = world
	_map_texture = tex


func refresh_map(player_pos: Vector3) -> void:
	_map_player = player_pos
	if map_root.visible:
		map_canvas.queue_redraw()


func _draw_map() -> void:
	var size := map_canvas.size
	var scale := minf(size.x / _map_world.x, size.y / _map_world.y)
	var off := Vector2((size.x - _map_world.x * scale) * 0.5, (size.y - _map_world.y * scale) * 0.5)

	map_canvas.draw_rect(Rect2(off, _map_world * scale), Color(0.16, 0.20, 0.16, 1.0), true)
	if _map_texture:
		map_canvas.draw_texture_rect(_map_texture,
			Rect2(off, _map_world * scale), false, Color(1, 1, 1, 0.92))
	var border := Color(0.92, 0.72, 0.34, 0.8)
	map_canvas.draw_rect(Rect2(off, _map_world * scale), border, false, 2.0)

	# world space -> map space: x is centred on the world, z likewise
	var to_map := func(p: Vector3) -> Vector2:
		return off + Vector2(p.x + _map_world.x * 0.5, p.z + _map_world.y * 0.5) * scale

	for m in _map_missions:
		var mk: Dictionary = m.get("marker", {})
		var p: Vector3 = Vector3(float(mk.get("x", 0)), 0, float(mk.get("z", 0)))
		var mp: Vector2 = to_map.call(p)
		var done: bool = bool(m.get("_done", false))
		var avail: bool = bool(m.get("_avail", false))
		var col := Color(0.55, 0.58, 0.58, 0.75)
		var r := 4.0
		if done:
			col = Color(0.45, 0.75, 0.45, 0.9)
		elif avail:
			col = Color(1.0, 0.82, 0.35, 1.0)
			r = 7.0
			map_canvas.draw_circle(mp, r + 5.0, Color(1.0, 0.82, 0.35, 0.22))
		map_canvas.draw_circle(mp, r, col)
		if avail:
			var num := String(m.get("id", "")).lstrip("m")
			if _font:
				map_canvas.draw_string(_font, mp + Vector2(11, 5), num,
					HORIZONTAL_ALIGNMENT_LEFT, -1, 15, Color(1, 1, 1, 0.95))

	var pp: Vector2 = to_map.call(_map_player)
	map_canvas.draw_circle(pp, 5.0, Color(0.45, 0.82, 1.0))
	map_canvas.draw_arc(pp, 9.0, 0, TAU, 20, Color(0.45, 0.82, 1.0, 0.5), 2.0)

	if _font:
		var hint := "Z 关闭地图"
		map_canvas.draw_string(_font, off + Vector2(12, size.y - 14), hint,
			HORIZONTAL_ALIGNMENT_LEFT, -1, 17, Color(0.9, 0.92, 0.9, 0.8))